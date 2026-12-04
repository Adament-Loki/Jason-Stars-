import type { IncomingMessage, ServerResponse } from "node:http";
import { formatWeight, isField, normalizedGrWeights, type PartAvailability } from "@jason-stars/engine/research";
import { sendJson } from "./http.js";
import type { ResearchEmpire } from "./research-empire.js";
import type { TechLibrary } from "./tech-library.js";

const MAX_BODY_BYTES = 64 * 1024;

export async function handleResearch(
  request: IncomingMessage,
  response: ServerResponse,
  path: string,
  tech: TechLibrary,
  empire: ResearchEmpire,
): Promise<boolean> {
  if (!path.startsWith("/api/research")) return false;
  if (path === "/api/research/status" && request.method === "GET") {
    const state = tech.state();
    sendJson(response, 200, {
      schema: "researchStatus",
      ready: state.ready,
      problems: state.problems,
      warnings: state.warnings,
      components: state.registry?.componentCount ?? 0,
      hulls: state.registry?.hullCount ?? 0,
    });
    return true;
  }
  if (path === "/api/research/config" && request.method === "GET") {
    const registry = tech.state().registry;
    if (!registry) {
      sendJson(response, 500, { schema: "researchError", message: "The tech library is not ready." });
      return true;
    }
    const weights = normalizedGrWeights(registry.config, "energy");
    sendJson(response, 200, {
      schema: "researchConfig",
      researchBudget: registry.config.researchBudget,
      generalizedResearch: {
        ...registry.config.generalizedResearch,
        primaryLabel: formatWeight(weights.energy),
        otherLabel: formatWeight(weights.weapons),
      },
      featureFlags: registry.config.featureFlags,
      resourcesPerTurn: registry.config.demo.resourcesPerTurn,
    });
    return true;
  }
  if (path === "/api/research/state" && request.method === "GET") return reply(response, empire.view());
  if (path === "/api/research/allocation" && request.method === "PUT") {
    const body = await readJson(request);
    if (body instanceof ReadFailure) return fail(response, body);
    return reply(response, empire.setAllocation(body));
  }
  if (path === "/api/research/race" && request.method === "PUT") {
    const body = await readJson(request);
    if (body instanceof ReadFailure) return fail(response, body);
    return reply(response, empire.setRace(body));
  }
  if (path === "/api/research/turn" && request.method === "POST") return reply(response, empire.applyTurn());
  if (path === "/api/research/tree" && request.method === "GET") {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const field = url.searchParams.get("field");
    const state = url.searchParams.get("state");
    return sendResult(response, empire.tree({
      showUnusable: url.searchParams.get("showUnusable") === "1",
      combinedOnly: url.searchParams.get("combined") === "1",
      planetaryOnly: url.searchParams.get("planetary") === "1",
      ...(field && isField(field) ? { field } : {}),
      ...(isAvailability(state) ? { state } : {}),
      ...(url.searchParams.get("category") ? { category: url.searchParams.get("category") ?? "" } : {}),
      ...(url.searchParams.get("text") ? { text: url.searchParams.get("text") ?? "" } : {}),
    }));
  }
  if (path.startsWith("/api/research/parts/") && request.method === "GET") {
    const partId = decodeURIComponent(path.slice("/api/research/parts/".length));
    return sendResult(response, empire.detail(partId));
  }
  if (path === "/api/research/focus" && request.method === "POST") {
    const body = await readJson(request);
    if (body instanceof ReadFailure) return fail(response, body);
    const partId = body && typeof body === "object" && !Array.isArray(body) && typeof (body as { partId?: unknown }).partId === "string"
      ? (body as { partId: string }).partId
      : "";
    return reply(response, empire.focus(partId));
  }
  sendJson(response, 404, { schema: "researchError", message: "Not found." });
  return true;
}

function isAvailability(value: string | null): value is PartAvailability {
  return value === "researched" || value === "soon" || value === "locked" || value === "special";
}

function sendResult(response: ServerResponse, result: ReturnType<ResearchEmpire["tree"]>): boolean {
  if (!result.ok) {
    sendJson(response, result.status, { schema: "researchError", message: result.message });
    return true;
  }
  sendJson(response, 200, result.body);
  return true;
}

function reply(response: ServerResponse, result: ReturnType<ResearchEmpire["view"]>): boolean {
  if (!result.ok) {
    sendJson(response, result.status, { schema: "researchError", message: result.message });
    return true;
  }
  sendJson(response, 200, result.view);
  return true;
}

class ReadFailure {
  constructor(readonly message: string) {}
}

function fail(response: ServerResponse, failure: ReadFailure): boolean {
  sendJson(response, 400, { schema: "researchError", message: failure.message });
  return true;
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > MAX_BODY_BYTES) return new ReadFailure("Request body is too large.");
    chunks.push(buffer);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) return {};
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return new ReadFailure("Request body must be JSON.");
  }
}
