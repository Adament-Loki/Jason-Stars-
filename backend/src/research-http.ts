import type { IncomingMessage, ServerResponse } from "node:http";
import { sendJson } from "./http.js";
import type { TechLibrary } from "./tech-library.js";

export async function handleResearch(
  request: IncomingMessage,
  response: ServerResponse,
  path: string,
  tech: TechLibrary,
): Promise<boolean> {
  if (path !== "/api/research/status" || request.method !== "GET") return false;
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
