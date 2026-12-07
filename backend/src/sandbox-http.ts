import type { IncomingMessage, ServerResponse } from "node:http";
import { sendJson } from "./http.js";

export function resolveSandboxFlag(enabledInConfig: boolean, env: NodeJS.ProcessEnv): boolean {
  if (env.FEATURE_BALANCE_SANDBOX === "true") return true;
  if (env.FEATURE_BALANCE_SANDBOX === "false") return false;
  return enabledInConfig;
}

export function handleSandbox(
  request: IncomingMessage,
  response: ServerResponse,
  path: string,
  enabled: boolean,
): boolean {
  if (!path.startsWith("/api/sandbox")) return false;
  if (!enabled) {
    sendJson(response, 404, { schema: "designError", message: "Balance sandbox is off." });
    return true;
  }
  if (path === "/api/sandbox/sets" && request.method === "GET") {
    sendJson(response, 200, { sets: [] });
    return true;
  }
  sendJson(response, 404, { schema: "designError", message: "Not found." });
  return true;
}
