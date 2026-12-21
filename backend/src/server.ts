import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  SCHEMA_VERSION,
  errorDocument,
  parseUniverseRequest,
  type UniverseCatalog,
  type UniverseSnapshot,
} from "@jason-stars/contracts";
import { UniverseInputError, createUniverse, listUniverseSizes } from "@jason-stars/engine";
import type { BattleConfig } from "@jason-stars/contracts";
import { defaultBattleConfig, runBattle } from "@jason-stars/engine/battle";
import { catalogFromRegistry } from "./battle-catalog.js";
import { demoSetup } from "./battle-demo.js";
import { handleBattle, stamp } from "./battle-http.js";
import { BattleStore, loadPlanTemplates } from "./battle-store.js";
import { sendJson } from "./http.js";
import { createDesignStore, type DesignStore } from "./design-store.js";
import { openHullPacks } from "./hull-pack-store.js";
import { handleDesigns } from "./design-http.js";
import { createResearchEmpire, type ResearchEmpire } from "./research-empire.js";
import { handleResearch } from "./research-http.js";
import { handleSandbox, resolveSandboxFlag } from "./sandbox-http.js";
import { createEditorToken, handleTechEditor } from "./tech-editor-http.js";
import { UniverseStore } from "./store.js";
import { openDatabase } from "./db/open.js";
import { migrate } from "./db/migrate.js";
import { SqliteGameStore, type GameStore } from "./db/store.js";
import { defaultTechRoot, openTechLibrary, type TechLibrary } from "./tech-library.js";
import { loadGameConfig } from "./game-config.js";
import type { GameConfig } from "@jason-stars/contracts";
import { handleGames } from "./games-http.js";
import { handleGameTurns } from "./game-http.js";
import { loadRulesBundle } from "./rules-bundle.js";
import type { RulesBundle } from "@jason-stars/engine/game";

const MAX_BODY_BYTES = 16 * 1024;

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

class BodyTooLarge extends Error {}

export function createUniverseServer(
  options: {
    store?: UniverseStore;
    staticRoot?: string;
    techRoot?: string;
    nodeEnv?: string;
    watchTech?: boolean;
    battleLab?: boolean;
    sandboxEnv?: NodeJS.ProcessEnv;
    sandboxDir?: string;
    hullPackDir?: string;
    hullBuilderEnv?: NodeJS.ProcessEnv;
    dbPath?: string;
    gameStore?: GameStore;
    gameConfig?: GameConfig;
  } = {},
) {
  const store = options.store ?? new UniverseStore();
  const db = options.gameStore ? undefined : openDatabase(options.dbPath ?? ":memory:");
  if (db) migrate(db);
  const gameStore = options.gameStore ?? new SqliteGameStore(db!);
  const techRoot = options.techRoot ?? defaultTechRoot();
  const gameConfig = options.gameConfig ?? loadGameConfig(techRoot);
  const loadedRules = loadRulesBundle(techRoot);
  if (!loadedRules.ok) throw new Error(`rules bundle failed to load:\n${loadedRules.problems.join("\n")}`);
  const rules = loadedRules.bundle;
  const staticRoot = options.staticRoot === undefined ? undefined : resolve(options.staticRoot);
  const nodeEnv = options.nodeEnv ?? "development";
  const tech = openTechLibrary(options.techRoot ?? defaultTechRoot(), {
    watch: options.watchTech === true,
    cache: options.techRoot === undefined && options.watchTech !== true,
  });
  const empire = createResearchEmpire(tech);
  const techEditorToken = createEditorToken();
  const battle = openBattle(tech.root, options.battleLab);
  const hullPackDir = options.hullPackDir ?? join(dirname(tech.root), "..", "data", "hull-packs");
  const hullBuilder = (options.hullBuilderEnv ?? process.env).FEATURE_HULL_BUILDER !== "false"
    && tech.state().registry?.designConfig?.hullBuilder.enabled !== false;
  const designs = createDesignStore(tech, { host: "standalone", hullPacks: openHullPacks(resolve(hullPackDir)), hullBuilder });
  const empireDesigns = createDesignStore(tech, { host: "empire", hullBuilder: false });
  const sandboxEnabled = resolveSandboxFlag(tech.state().registry?.designConfig?.featureFlags.FEATURE_BALANCE_SANDBOX === true, options.sandboxEnv ?? process.env);
  const sandboxDir = options.sandboxDir ?? join(dirname(tech.root), "sandbox-sets");
  const registry = tech.state().registry;
  if (registry) {
    try {
      battle.store.saveBattle(
        stamp(runBattle(demoSetup(), battle.config, catalogFromRegistry(registry)), battle.config),
        "demo",
      );
    } catch (error) {
      console.warn(`demo battle skipped: ${error instanceof Error ? error.message : "unknown"}`);
    }
  }
  if (nodeEnv === "production" && !tech.state().ready) {
    throw new Error(`tech library failed to load:\n${tech.state().problems.join("\n")}`);
  }

  const server = createServer((request, response) => {
    void handle(request, response, store, staticRoot, tech, empire, techEditorToken, battle, designs, empireDesigns, sandboxEnabled, sandboxDir, gameStore, gameConfig, rules).catch((error: unknown) => {
      if (response.headersSent) {
        response.end();
        return;
      }
      if (error instanceof BodyTooLarge) {
        sendJson(response, 400, errorDocument("invalidMessage", "bodyInvalid"));
        return;
      }
      sendJson(response, 500, errorDocument("invalidMessage", "generationFailed"));
    });
  });

  return { server, store, tech, battleLab: battle.battleLab, designs, empireDesigns, sandboxEnabled, gameStore, gameConfig };
}

async function handle(
  request: IncomingMessage,
  response: ServerResponse,
  store: UniverseStore,
  staticRoot: string | undefined,
  tech: TechLibrary,
  empire: ResearchEmpire,
  techEditorToken: string,
  battle: OpenBattle,
  designs: DesignStore,
  empireDesigns: DesignStore,
  sandboxEnabled: boolean,
  sandboxDir: string,
  gameStore: GameStore,
  gameConfig: GameConfig,
  rules: RulesBundle,
): Promise<void> {
  const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;

  if (path.startsWith("/api/games") || path.startsWith("/api/races") || path === "/api/game-config") {
    if (await handleGameTurns(request, response, path, gameStore, rules)) return;
    if (await handleGames(request, response, path, gameStore, gameConfig, rules)) return;
  }

  if (path.startsWith("/api/tech-editor")) {
    if (await handleTechEditor(request, response, path, techEditorToken, tech)) return;
  }
  if (path.startsWith("/api/research")) {
    if (await handleResearch(request, response, path, tech, empire)) return;
  }
  if (path.startsWith("/api/empire/designs") || path.startsWith("/api/designs")) {
    try {
      if (path.startsWith("/api/empire/designs")) {
        if (await handleDesigns(request, response, path, empireDesigns, "/api/empire/designs")) return;
      }
      if (await handleDesigns(request, response, path, designs)) return;
    } catch (error) {
      const detail = error instanceof Error && error.message ? error.message : "The designer could not load.";
      console.warn(`designer request failed: ${detail}`);
      if (!response.headersSent) sendJson(response, 500, { schema: "designError", message: detail });
      return;
    }
  }
  if (path.startsWith("/api/sandbox")) {
    if (await handleSandbox(request, response, path, sandboxEnabled, tech, sandboxDir)) return;
  }
  if (path.startsWith("/api/battle")) {
    const registry = tech.state().registry;
    const catalog = registry ? catalogFromRegistry(registry) : { parts: new Map() };
    if (await handleBattle(request, response, path, battle.store, battle.config, catalog, battle.battleLab)) return;
  }

  if (path === "/api/sizes" && request.method === "GET") {
    const catalog: UniverseCatalog = {
      schema: "universeCatalog",
      schemaVersion: SCHEMA_VERSION,
      sizes: listUniverseSizes(),
    };
    sendJson(response, 200, catalog);
    return;
  }

  if (path === "/api/universe" && request.method === "GET") {
    const snapshot: UniverseSnapshot = {
      schema: "universeSnapshot",
      schemaVersion: SCHEMA_VERSION,
      universe: store.get() ?? null,
    };
    sendJson(response, 200, snapshot);
    return;
  }

  if (path === "/api/universe" && request.method === "POST") {
    await postUniverse(request, response, store);
    return;
  }

  if (path.startsWith("/api/")) {
    sendJson(response, 404, errorDocument("invalidMessage", "notFound"));
    return;
  }

  if (request.method === "GET" || request.method === "HEAD") {
    if (await servePackImage(request, response, designs, path)) return;
    if (await serveTechImage(request, response, tech.root, path)) return;
    if (await serveRaceImage(request, response, path)) return;
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    sendJson(response, 405, errorDocument("invalidMessage", "notFound"));
    return;
  }

  if (staticRoot && (await serveStatic(request, response, staticRoot, path))) return;

  sendJson(response, 404, errorDocument("invalidMessage", "notFound"));
}

type OpenBattle = {
  store: BattleStore;
  config: BattleConfig;
  battleLab: boolean;
};

function openBattle(techRoot: string, battleLabOverride: boolean | undefined): OpenBattle {
  let config: BattleConfig = defaultBattleConfig;
  try {
    config = JSON.parse(readFileSync(join(techRoot, "battle.config.json"), "utf8")) as BattleConfig;
  } catch {
    config = defaultBattleConfig;
  }
  const battleLab = battleLabOverride ?? config.featureFlags.battleLab;
  config = { ...config, featureFlags: { ...config.featureFlags, battleLab } };
  const store = new BattleStore(loadPlanTemplates());
  return { store, config, battleLab };
}

async function postUniverse(
  request: IncomingMessage,
  response: ServerResponse,
  store: UniverseStore,
): Promise<void> {
  const raw = await readBody(request);
  let payload: unknown;
  try {
    payload = JSON.parse(raw) as unknown;
  } catch {
    sendJson(response, 400, errorDocument("invalidMessage", "bodyInvalid"));
    return;
  }

  const parsed = parseUniverseRequest(payload);
  if (!parsed.ok) {
    sendJson(response, 400, errorDocument("invalidMessage", parsed.reason));
    return;
  }

  try {
    const document = createUniverse(parsed.value).toDocument();
    store.commit(document);
    sendJson(response, 200, document);
  } catch (error) {
    if (error instanceof UniverseInputError) {
      sendJson(response, 400, errorDocument("invalidMessage", error.reason));
      return;
    }
    throw error;
  }
}

async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > MAX_BODY_BYTES) throw new BodyTooLarge();
    chunks.push(buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

const PACK_IMAGE = /^\/images\/hull-packs\/([a-z0-9]+(?:-[a-z0-9]+)*)\/([a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)?\.png)$/;
const TECH_IMAGE = /^\/images\/(?:components|hulls)(?:\/128)?\/[a-z0-9]+(?:-[a-z0-9]+)*\.png$/;
const RACE_IMAGE = /^\/images\/races\/(?:(?:portraits|sigils)(?:\/(?:128|32|16))?\/race-(?:0[1-9]|1\d|2[0-5])|sigils(?:\/(?:128|32|16))?\/generic-(?:0[1-9]|1[0-9]|20))\.png$/;

function raceImageDir(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), "../../race-icons/images");
}

async function servePackImage(
  request: IncomingMessage,
  response: ServerResponse,
  designs: DesignStore,
  pathname: string,
): Promise<boolean> {
  const match = PACK_IMAGE.exec(pathname);
  if (!match) return false;
  const body = designs.readArt(match[1] ?? "", match[2] ?? "");
  if (!body) {
    sendJson(response, 404, errorDocument("invalidMessage", "notFound"));
    return true;
  }
  writeBytes(response, request.method === "HEAD", body, "image/png", "private, max-age=30");
  return true;
}

async function serveTechImage(
  request: IncomingMessage,
  response: ServerResponse,
  techRoot: string,
  pathname: string,
): Promise<boolean> {
  if (!TECH_IMAGE.test(pathname)) return false;
  const root = resolve(techRoot);
  const filePath = resolve(root, `.${pathname}`);
  const images = `${root}${sep}images${sep}`;
  if (!filePath.startsWith(images)) return false;
  const body = await readFile(filePath).catch(() => undefined);
  if (!body) {
    sendJson(response, 404, errorDocument("invalidMessage", "notFound"));
    return true;
  }
  writeBytes(response, request.method === "HEAD", body, "image/png", "public, max-age=86400");
  return true;
}

async function serveRaceImage(
  request: IncomingMessage,
  response: ServerResponse,
  pathname: string,
): Promise<boolean> {
  if (!RACE_IMAGE.test(pathname)) return false;
  const root = raceImageDir();
  const filePath = resolve(root, pathname.slice("/images/races/".length));
  if (!filePath.startsWith(`${root}${sep}`)) return false;
  const body = await readFile(filePath).catch(() => undefined);
  if (!body) {
    sendJson(response, 404, errorDocument("invalidMessage", "notFound"));
    return true;
  }
  writeBytes(response, request.method === "HEAD", body, "image/png", "public, max-age=86400");
  return true;
}

async function serveStatic(
  request: IncomingMessage,
  response: ServerResponse,
  root: string,
  pathname: string,
): Promise<boolean> {
  const requested = pathname === "/" ? "/index.html" : pathname;
  const filePath = resolve(root, `.${requested}`);
  if (filePath !== root && !filePath.startsWith(`${root}${sep}`)) return false;

  const body = await readFile(filePath).catch(() => undefined);
  if (!body) {
    if (extname(requested) !== "") return false;
    const index = await readFile(join(root, "index.html")).catch(() => undefined);
    if (!index) return false;
    writeBytes(response, request.method === "HEAD", index, "text/html; charset=utf-8");
    return true;
  }

  writeBytes(response, request.method === "HEAD", body, CONTENT_TYPES[extname(filePath)] ?? "application/octet-stream");
  return true;
}

function writeBytes(response: ServerResponse, head: boolean, body: Buffer, contentType: string, cacheControl?: string): void {
  response.writeHead(200, {
    "content-type": contentType,
    "content-length": body.length,
    "x-content-type-options": "nosniff",
    ...(cacheControl ? { "cache-control": cacheControl } : {}),
  });
  response.end(head ? undefined : body);
}
