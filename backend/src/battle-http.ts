import { createHash } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { BattleConfig, BattlePlan, BattleRecord, BattleSetup } from "@jason-stars/contracts";
import {
  canonicalJson,
  equalCostMatch,
  runBattle,
  simulateMany,
  validatePlan,
  type DesignCatalog,
} from "@jason-stars/engine/battle";
import { sendJson } from "./http.js";
import type { BattleStore } from "./battle-store.js";

const MAX_BODY_BYTES = 1024 * 1024;

export async function handleBattle(
  request: IncomingMessage,
  response: ServerResponse,
  path: string,
  store: BattleStore,
  config: BattleConfig,
  catalog: DesignCatalog,
  battleLab: boolean,
): Promise<boolean> {
  if (!path.startsWith("/api/battle")) return false;
  const url = new URL(request.url ?? "/", "http://127.0.0.1");

  if (path === "/api/battle/meta" && request.method === "GET") {
    sendJson(response, 200, { schema: "battleMeta", battleLab, rounds: config.rounds.max, board: config.board });
    return true;
  }

  if (path === "/api/battles" && request.method === "GET") {
    sendJson(response, 200, { schema: "battleList", battles: store.listBattles() });
    return true;
  }

  if (path === "/api/battles/simulate" && request.method === "POST") {
    if (!battleLab) return missing(response);
    const body = await readBody(request);
    if (body instanceof ReadFailure) return fail(response, body.status, body.message);
    const setup = asSetup(body);
    if (!setup) return fail(response, 400, "Expected a battle setup.");
    return runOne(response, store, setup, config, catalog);
  }

  if (path === "/api/battles/simulate-many" && request.method === "POST") {
    if (!battleLab) return missing(response);
    const body = await readBody(request);
    if (body instanceof ReadFailure) return fail(response, body.status, body.message);
    if (!body || typeof body !== "object") return fail(response, 400, "Expected a simulation request.");
    const record = body as { setup?: unknown; seeds?: unknown };
    const setup = asSetup(record.setup);
    const seeds = numberList(record.seeds);
    if (!setup || !seeds) return fail(response, 400, "Expected a setup and a list of seeds.");
    if (seeds.length > config.sandbox.maxSeeds) return fail(response, 400, `At most ${config.sandbox.maxSeeds} seeds.`);
    const summary = simulateMany(setup, seeds, config, catalog);
    sendJson(response, 200, { schema: "battleMany", ...summary });
    return true;
  }

  if (path === "/api/battles/equal-cost" && request.method === "POST") {
    if (!battleLab) return missing(response);
    const body = await readBody(request);
    if (body instanceof ReadFailure) return fail(response, body.status, body.message);
    const parsed = asEqualCost(body);
    if (!parsed) return fail(response, 400, "Expected an equal-cost request.");
    if (parsed.seeds.length > config.sandbox.maxSeeds) return fail(response, 400, `At most ${config.sandbox.maxSeeds} seeds.`);
    const summary = equalCostMatch({ ...parsed, config, catalog });
    sendJson(response, 200, { schema: "battleEqualCost", ...summary });
    return true;
  }

  if (path.startsWith("/api/battles/") && request.method === "GET") {
    const id = decodeURIComponent(path.slice("/api/battles/".length));
    const battle = store.getBattle(id);
    if (!battle) return fail(response, 404, "No battle with that id.");
    sendJson(response, 200, { schema: "battleDetail", id: battle.id, record: battle.record });
    return true;
  }

  const planMatch = /^\/api\/battle-plans\/(\d+)(?:\/([a-z0-9][a-z0-9-]{0,47}))?$/.exec(path);
  if (planMatch) {
    const player = Number(planMatch[1]);
    const id = planMatch[2];
    if (request.method === "GET" && !id) {
      sendJson(response, 200, { schema: "battlePlans", player, plans: store.plansFor(player) });
      return true;
    }
    if (request.method === "PUT" && id) {
      const body = await readBody(request);
      if (body instanceof ReadFailure) return fail(response, body.status, body.message);
      if (!isPlan(body) || body.id !== id) return fail(response, 400, "The plan id does not match the path.");
      const errors = validatePlan(body, { maxTargets: config.plans.maxTargets, boardWidth: config.board.width });
      if (body.isDefault && body.id !== "default") errors.push("Only the default plan can be the default.");
      if (errors.length > 0) return fail(response, 400, errors.join(" "));
      sendJson(response, 200, { schema: "battlePlans", player, plans: store.savePlan(player, body) });
      return true;
    }
    if (request.method === "DELETE" && id) {
      const result = store.deletePlan(player, id);
      if (!result.ok) return fail(response, 400, result.message);
      sendJson(response, 200, { schema: "battlePlans", player, plans: result.plans });
      return true;
    }
  }

  if (path.startsWith("/api/battle")) return missing(response);
  return false;
}

function runOne(
  response: ServerResponse,
  store: BattleStore,
  setup: BattleSetup,
  config: BattleConfig,
  catalog: DesignCatalog,
): boolean {
  try {
    const record = stamp(runBattle(setup, config, catalog), config);
    const stored = store.saveBattle(record);
    sendJson(response, 200, { schema: "battleDetail", id: stored.id, record });
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : "The battle could not be run.";
    return fail(response, 400, message);
  }
}

export function stamp(record: BattleRecord, config: BattleConfig): BattleRecord {
  return { ...record, configHash: `sha1:${createHash("sha1").update(canonicalJson(config)).digest("hex")}` };
}

function missing(response: ServerResponse): boolean {
  sendJson(response, 404, { schema: "battleError", message: "Not found." });
  return true;
}

function fail(response: ServerResponse, status: number, message: string): boolean {
  sendJson(response, status, { schema: "battleError", message });
  return true;
}

class ReadFailure {
  constructor(
    readonly status: number,
    readonly message: string,
  ) {}
}

async function readBody(request: IncomingMessage): Promise<unknown | ReadFailure> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > MAX_BODY_BYTES) return new ReadFailure(400, "The request body is too large.");
    chunks.push(buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    return new ReadFailure(400, "The request body is not JSON.");
  }
}

function asSetup(value: unknown): BattleSetup | undefined {
  if (!value || typeof value !== "object") return undefined;
  const setup = value as Partial<BattleSetup>;
  if (setup.schemaVersion !== 1 || typeof setup.seed !== "number") return undefined;
  if (!Array.isArray(setup.players) || setup.players.length < 2) return undefined;
  if (!Array.isArray(setup.designs) || !Array.isArray(setup.fleets) || !Array.isArray(setup.plans)) return undefined;
  if (!setup.location || typeof setup.location !== "object") return undefined;
  return setup as BattleSetup;
}

function numberList(value: unknown): number[] | undefined {
  if (!Array.isArray(value) || value.length === 0) return undefined;
  if (!value.every((item) => typeof item === "number" && Number.isInteger(item) && item >= 0)) return undefined;
  return value;
}

function asEqualCost(value: unknown): {
  setup: BattleSetup;
  budget: number;
  left: { player: number; designId: string; cost: number };
  right: { player: number; designId: string; cost: number };
  seeds: number[];
} | undefined {
  if (!value || typeof value !== "object") return undefined;
  const body = value as Record<string, unknown>;
  const setup = asSetup(body.setup);
  const seeds = numberList(body.seeds);
  const left = asSide(body.left);
  const right = asSide(body.right);
  if (!setup || !seeds || !left || !right || typeof body.budget !== "number") return undefined;
  return { setup, budget: body.budget, left, right, seeds };
}

function asSide(value: unknown): { player: number; designId: string; cost: number } | undefined {
  if (!value || typeof value !== "object") return undefined;
  const side = value as Record<string, unknown>;
  if (typeof side.player !== "number" || typeof side.designId !== "string" || typeof side.cost !== "number") return undefined;
  return { player: side.player, designId: side.designId, cost: side.cost };
}

function isPlan(value: unknown): value is BattlePlan {
  if (!value || typeof value !== "object") return false;
  const plan = value as Partial<BattlePlan>;
  return plan.schemaVersion === 1 && typeof plan.id === "string" && typeof plan.name === "string" && Array.isArray(plan.targets) && typeof plan.tactic === "string" && plan.attackWho !== undefined;
}
