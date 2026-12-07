import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import type { DesignContext, ShipDesign } from "@jason-stars/contracts";
import { NEUTRAL_MODIFIERS, computeDesignSpec, deriveMetrics, getBattleSimulator, isAvailable, libraryVersion, validateDesignFull, type DesignConfig } from "@jason-stars/engine/design";
import type { TechLibrary } from "./tech-library.js";
import { sendJson } from "./http.js";

const MAX_BODY_BYTES = 512 * 1024;

export function resolveSandboxFlag(enabledInConfig: boolean, env: NodeJS.ProcessEnv): boolean {
  if (env.FEATURE_BALANCE_SANDBOX === "true") return true;
  if (env.FEATURE_BALANCE_SANDBOX === "false") return false;
  return enabledInConfig;
}

export async function handleSandbox(
  request: IncomingMessage,
  response: ServerResponse,
  path: string,
  enabled: boolean,
  tech: TechLibrary,
  directory: string,
): Promise<boolean> {
  if (!path.startsWith("/api/sandbox")) return false;
  if (!enabled) {
    sendJson(response, 404, { schema: "designError", message: "Balance sandbox is off." });
    return true;
  }
  const registry = tech.state().registry;
  const config = registry?.designConfig;
  if (!registry || !config) {
    sendJson(response, 500, { schema: "designError", message: "The tech library is not ready." });
    return true;
  }
  if (path === "/api/sandbox/battle" && request.method === "GET") {
    const simulator = getBattleSimulator();
    sendJson(response, 200, { available: simulator !== null, version: simulator?.version ?? null });
    return true;
  }
  if (path === "/api/sandbox/sets" && request.method === "GET") {
    await mkdir(directory, { recursive: true });
    const names = (await readdir(directory)).filter((name) => name.endsWith(".json"));
    const sets = [];
    for (const name of names) {
      const text = await readFile(join(directory, name), "utf8");
      const parsed = JSON.parse(text) as { id?: string; name?: string };
      sets.push({ id: parsed.id ?? name.replace(/\.json$/, ""), name: parsed.name ?? name });
    }
    sendJson(response, 200, { sets });
    return true;
  }
  const one = path.match(/^\/api\/sandbox\/sets\/([a-z0-9-]{1,64})$/);
  if (one && request.method === "GET") {
    try {
      const text = await readFile(join(directory, `${one[1]}.json`), "utf8");
      sendJson(response, 200, JSON.parse(text) as unknown);
    } catch {
      sendJson(response, 404, { schema: "designError", message: "Sandbox set not found." });
    }
    return true;
  }
  if (one && request.method === "PUT") {
    const body = await readJson(request);
    if (body instanceof ReadFailure) {
      sendJson(response, 400, { schema: "designError", message: body.message });
      return true;
    }
    const problem = validateSet(body);
    if (problem) {
      sendJson(response, 400, { schema: "designError", message: problem });
      return true;
    }
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, `${one[1]}.json`), `${JSON.stringify(body, null, 2)}\n`);
    sendJson(response, 200, { ok: true });
    return true;
  }
  if (path === "/api/sandbox/evaluate" && request.method === "POST") {
    const body = await readJson(request);
    if (body instanceof ReadFailure || !body || typeof body !== "object") {
      sendJson(response, 400, { schema: "designError", message: "Evaluate body must be an object." });
      return true;
    }
    const source = body as Record<string, unknown>;
    const ctx = withMt(readContext(source.context), source.context, registry);
    const movement = source.movementModel === "stars" ? "stars" : "repo";
    const cloak = source.cloakModel === "percentSum" ? "percentSum" : "units";
    const tuned: DesignConfig = { ...config, movementModel: movement, cloakModel: cloak };
    const designs = Array.isArray(source.designs) ? source.designs : [];
    const rows = designs.flatMap((item) => {
      const design = readLooseDesign(item);
      if (!design) return [];
      const spec = computeDesignSpec(design, registry, ctx, tuned);
      return [{
        id: design.id,
        spec,
        messages: validateDesignFull(design, registry, ctx, tuned),
        metrics: deriveMetrics(spec, config.sandbox.mineralWeights, config.sandbox.fleetBudgetDefault),
        unknown: design.slots.filter((slot) => slot.partId && !registry.parts.has(slot.partId)).map((slot) => slot.partId),
      }];
    });
    sendJson(response, 200, { libraryVersion: libraryVersion(registry), rows });
    return true;
  }
  if (path === "/api/sandbox/hulls" && request.method === "POST") {
    const body = await readJson(request);
    const ctx = withMt(readContext(body), body, registry);
    const hulls = [...registry.hulls.values()].map((hull) => {
      const access = isAvailable(hull, ctx, registry);
      return { id: hull.id, name: hull.name, kind: hull.category === "StarbaseHull" ? "starbase" : "ship", available: access.available };
    });
    sendJson(response, 200, { hulls });
    return true;
  }
  sendJson(response, 404, { schema: "designError", message: "Not found." });
  return true;
}

function validateSet(body: unknown): string | null {
  if (!body || typeof body !== "object") return "A sandbox set must be an object.";
  const source = body as Record<string, unknown>;
  if (typeof source.id !== "string" || typeof source.name !== "string" || !Array.isArray(source.designs) || !source.context) {
    return "A sandbox set needs an id, name, context, and designs.";
  }
  return null;
}

function withMt(ctx: DesignContext, raw: unknown, registry: { components: ReadonlyMap<string, { id: string; mtOnly: boolean }> }): DesignContext {
  if (!raw || typeof raw !== "object" || (raw as { includeMt?: unknown }).includeMt !== true) return ctx;
  return { ...ctx, ownedMtParts: [...registry.components.values()].filter((part) => part.mtOnly).map((part) => part.id) };
}

function readContext(body: unknown): DesignContext {
  const source = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const levels = source.techLevels && typeof source.techLevels === "object" ? (source.techLevels as Record<string, unknown>) : {};
  const field = (name: string) => (typeof levels[name] === "number" ? Math.max(0, Math.min(42, levels[name] as number)) : 0);
  return {
    techLevels: {
      energy: field("energy"),
      weapons: field("weapons"),
      propulsion: field("propulsion"),
      construction: field("construction"),
      electronics: field("electronics"),
      biotechnology: field("biotechnology"),
      miniaturization: field("miniaturization"),
      planetary: field("planetary"),
    },
    prt: typeof source.prt === "string" ? source.prt : "JoAT",
    lrts: Array.isArray(source.lrts) ? source.lrts.filter((item): item is string => typeof item === "string") : [],
    ownedMtParts: [],
    ignoreTech: source.ignoreTech === true,
    raceModifiers: { ...NEUTRAL_MODIFIERS },
  };
}

function readLooseDesign(body: unknown): ShipDesign | null {
  if (!body || typeof body !== "object") return null;
  const source = body as Record<string, unknown>;
  if (typeof source.hullId !== "string") return null;
  const slots = Array.isArray(source.slots)
    ? source.slots.flatMap((slot) => {
        if (!slot || typeof slot !== "object") return [];
        const record = slot as Record<string, unknown>;
        return [{
          slotIndex: typeof record.slotIndex === "number" ? record.slotIndex : 0,
          partId: typeof record.partId === "string" ? record.partId : null,
          quantity: typeof record.quantity === "number" ? record.quantity : 0,
        }];
      })
    : [];
  return {
    id: typeof source.id === "string" ? source.id : "sandbox",
    empireId: "sandbox",
    kind: source.kind === "starbase" ? "starbase" : "ship",
    name: typeof source.name === "string" ? source.name : "Design",
    notes: "",
    hullId: source.hullId,
    imageIndex: 0,
    slots,
    version: 0,
    createdTurn: 0,
    libraryVersion: "",
    ownerKind: "own",
    obsolete: false,
  };
}

class ReadFailure {
  constructor(readonly message: string) {}
}

function readJson(request: IncomingMessage): Promise<unknown | ReadFailure> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        resolve(new ReadFailure("Body is too large."));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown);
      } catch {
        resolve(new ReadFailure("Body must be JSON."));
      }
    });
    request.on("error", () => resolve(new ReadFailure("The request could not be read.")));
  });
}
