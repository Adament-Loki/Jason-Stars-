import type { IncomingMessage, ServerResponse } from "node:http";
import { sendJson } from "./http.js";
import type { DesignStore } from "./design-store.js";

const MAX_BODY_BYTES = 64 * 1024;

export async function handleDesigns(
  request: IncomingMessage,
  response: ServerResponse,
  path: string,
  store: DesignStore,
): Promise<boolean> {
  if (!path.startsWith("/api/designs")) return false;
  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  if (path === "/api/designs/hulls" && request.method === "GET") {
    const result = store.hulls();
    return send(response, result.ok ? { status: 200, body: { hulls: result.hulls } } : result);
  }
  if (path === "/api/designs/parts" && request.method === "GET") {
    const hullId = url.searchParams.get("hullId") ?? "";
    const slotText = url.searchParams.get("slotIndex");
    const slotIndex = slotText === null || slotText === "" ? null : Number(slotText);
    const result = store.parts(hullId, slotIndex !== null && Number.isInteger(slotIndex) ? slotIndex : null, url.searchParams.get("showLocked") === "1");
    return send(response, result.ok ? { status: 200, body: { parts: result.parts } } : result);
  }
  if (path === "/api/designs" && request.method === "GET") {
    const kind = url.searchParams.get("kind");
    const result = store.list(kind === "ship" || kind === "starbase" ? kind : undefined);
    return send(response, result.ok ? { status: 200, body: { designs: result.designs } } : result);
  }
  if (path === "/api/designs/upgrade" && request.method === "POST") {
    const body = await readJson(request);
    if (body instanceof ReadFailure) return fail(response, body.message);
    const result = store.upgrade(body);
    return send(response, result.ok ? { status: 200, body: { cost: result.cost } } : result);
  }
  if (path === "/api/designs/preview" && request.method === "POST") {
    const body = await readJson(request);
    if (body instanceof ReadFailure) return fail(response, body.message);
    const result = store.preview(body);
    return send(response, result.ok ? { status: 200, body: { spec: result.spec, messages: result.messages } } : result);
  }
  if (path === "/api/designs" && request.method === "POST") {
    const body = await readJson(request);
    if (body instanceof ReadFailure) return fail(response, body.message);
    const result = store.create(body);
    return send(response, result.ok ? { status: 201, body: result.design } : result);
  }
  const copy = path.match(/^\/api\/designs\/([^/]+)\/copy$/);
  if (copy && request.method === "POST") {
    const body = await readJson(request);
    if (body instanceof ReadFailure) return fail(response, body.message);
    const result = store.copy(decodeURIComponent(copy[1] ?? ""), body);
    return send(response, result.ok ? { status: 201, body: result.design } : result);
  }
  const one = path.match(/^\/api\/designs\/([^/]+)$/);
  if (one && request.method === "PUT") {
    const body = await readJson(request);
    if (body instanceof ReadFailure) return fail(response, body.message);
    const result = store.update(decodeURIComponent(one[1] ?? ""), body);
    return send(response, result.ok ? { status: 200, body: result.design } : result);
  }
  if (one && request.method === "DELETE") {
    const result = store.remove(decodeURIComponent(one[1] ?? ""), url.searchParams.get("confirm") === "destroy");
    return send(response, result.ok ? { status: 200, body: { ok: true } } : result);
  }
  sendJson(response, 404, { schema: "designError", message: "Not found." });
  return true;
}

function send(response: ServerResponse, result: { status: number; body: unknown } | { ok: false; status: number; message: string }): boolean {
  if ("ok" in result) {
    sendJson(response, result.status, { schema: "designError", message: result.message });
    return true;
  }
  sendJson(response, result.status, result.body);
  return true;
}

function fail(response: ServerResponse, message: string): boolean {
  sendJson(response, 400, { schema: "designError", message });
  return true;
}

class ReadFailure {
  constructor(readonly message: string) {}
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
