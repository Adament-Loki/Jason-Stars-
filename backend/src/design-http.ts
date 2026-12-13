import type { IncomingMessage, ServerResponse } from "node:http";
import { sendJson } from "./http.js";
import type { DesignStore } from "./design-store.js";

const MAX_BODY_BYTES = 64 * 1024;
const MAX_ART_BYTES = 4 * 1024 * 1024;

export async function handleDesigns(
  request: IncomingMessage,
  response: ServerResponse,
  path: string,
  store: DesignStore,
  mount = "/api/designs",
): Promise<boolean> {
  if (!path.startsWith(mount)) return false;
  const route = path.slice(mount.length) || "/";
  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  if (route === "/session" && request.method === "GET") {
    const result = store.session();
    return send(response, result.ok ? { status: 200, body: result.session } : result);
  }
  if (route === "/hulls" && request.method === "GET") {
    const result = store.hulls();
    return send(response, result.ok ? { status: 200, body: { hulls: result.hulls }, cache: "private, max-age=30" } : result);
  }
  if (route === "/parts" && request.method === "GET") {
    const hullId = url.searchParams.get("hullId") ?? "";
    const slotText = url.searchParams.get("slotIndex");
    const slotIndex = slotText === null || slotText === "" ? null : Number(slotText);
    const result = store.parts(hullId, slotIndex !== null && Number.isInteger(slotIndex) ? slotIndex : null, url.searchParams.get("showLocked") === "1");
    return send(response, result.ok ? { status: 200, body: { parts: result.parts }, cache: "private, max-age=30" } : result);
  }
  if (route === "/" && request.method === "GET") {
    const kind = url.searchParams.get("kind");
    const result = store.list(kind === "ship" || kind === "starbase" ? kind : undefined);
    return send(response, result.ok ? { status: 200, body: { designs: result.designs } } : result);
  }
  if (route === "/upgrade" && request.method === "POST") {
    const body = await readJson(request, MAX_BODY_BYTES);
    if (body instanceof ReadFailure) return fail(response, body.message);
    const result = store.upgrade(body);
    return send(response, result.ok ? { status: 200, body: { cost: result.cost } } : result);
  }
  if (route === "/preview" && request.method === "POST") {
    const body = await readJson(request, MAX_BODY_BYTES);
    if (body instanceof ReadFailure) return fail(response, body.message);
    const result = store.preview(body);
    return send(response, result.ok ? { status: 200, body: { spec: result.spec, messages: result.messages, engineAdvice: result.engineAdvice } } : result);
  }
  if (route === "/hull-packs" && request.method === "GET") {
    const result = store.packs();
    return send(response, result.ok ? { status: 200, body: { packs: result.packs } } : result);
  }
  if (route === "/hull-packs" && request.method === "POST") {
    const body = await readJson(request, MAX_BODY_BYTES);
    if (body instanceof ReadFailure) return fail(response, body.message);
    const name = body && typeof body === "object" ? (body as { name?: unknown }).name : "";
    const result = store.createPack(typeof name === "string" ? name : "");
    return send(response, result.ok ? { status: 201, body: result.pack } : result);
  }
  if (route === "/hull-packs/import" && request.method === "POST") {
    const body = await readJson(request, MAX_ART_BYTES);
    if (body instanceof ReadFailure) return fail(response, body.message);
    const result = store.importPack(body);
    return send(response, result.ok ? { status: 201, body: result.pack } : result);
  }
  const art = route.match(/^\/hull-packs\/([^/]+)\/hulls\/([^/]+)\/art$/);
  if (art && request.method === "POST") {
    const body = await readJson(request, MAX_ART_BYTES);
    if (body instanceof ReadFailure) return fail(response, body.message);
    const result = store.saveArt(decodeURIComponent(art[1] ?? ""), decodeURIComponent(art[2] ?? ""), body);
    return send(response, result.ok ? { status: 200, body: { image: result.image } } : result);
  }
  const hull = route.match(/^\/hull-packs\/([^/]+)\/hulls\/([^/]+)$/);
  if (hull && request.method === "PUT") {
    const body = await readJson(request, MAX_BODY_BYTES);
    if (body instanceof ReadFailure) return fail(response, body.message);
    const result = store.saveHull(decodeURIComponent(hull[1] ?? ""), body);
    return send(response, result.ok ? { status: 200, body: result.pack } : result);
  }
  const pack = route.match(/^\/hull-packs\/([^/]+)$/);
  if (pack && request.method === "GET") {
    const result = store.packs();
    if (!result.ok) return send(response, result);
    const found = result.packs.find((item) => item.id === decodeURIComponent(pack[1] ?? ""));
    if (!found) return fail(response, "Pack not found.");
    return send(response, { status: 200, body: found });
  }
  if (pack && request.method === "PUT") {
    const body = await readJson(request, MAX_BODY_BYTES);
    if (body instanceof ReadFailure) return fail(response, body.message);
    const name = body && typeof body === "object" ? (body as { name?: unknown }).name : "";
    const result = store.renamePack(decodeURIComponent(pack[1] ?? ""), typeof name === "string" ? name : "");
    return send(response, result.ok ? { status: 200, body: result.pack } : result);
  }
  if (pack && request.method === "DELETE") {
    const result = store.deletePack(decodeURIComponent(pack[1] ?? ""));
    return send(response, result.ok ? { status: 200, body: { ok: true } } : result);
  }
  if (route === "/" && request.method === "POST") {
    const body = await readJson(request, MAX_BODY_BYTES);
    if (body instanceof ReadFailure) return fail(response, body.message);
    const result = store.create(body);
    return send(response, result.ok ? { status: 201, body: result.design } : result);
  }
  const copy = route.match(/^\/([^/]+)\/copy$/);
  if (copy && request.method === "POST") {
    const body = await readJson(request, MAX_BODY_BYTES);
    if (body instanceof ReadFailure) return fail(response, body.message);
    const result = store.copy(decodeURIComponent(copy[1] ?? ""), body);
    return send(response, result.ok ? { status: 201, body: result.design } : result);
  }
  const one = route.match(/^\/([^/]+)$/);
  if (one && request.method === "PUT") {
    const body = await readJson(request, MAX_BODY_BYTES);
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

function send(
  response: ServerResponse,
  result: { status: number; body: unknown; cache?: string } | { ok: false; status: number; message: string; reason?: string; messages?: unknown },
): boolean {
  if ("ok" in result) {
    if (result.reason === "invalidDesign") {
      sendJson(response, 400, { ok: false, reason: "invalidDesign", messages: result.messages ?? [] });
      return true;
    }
    if (result.reason === "hullBuilderDisabledInGame") {
      sendJson(response, 404, { ok: false, reason: "hullBuilderDisabledInGame" });
      return true;
    }
    sendJson(response, result.status, { schema: "designError", message: result.message });
    return true;
  }
  sendJson(response, result.status, result.body, result.cache);
  return true;
}

function fail(response: ServerResponse, message: string): boolean {
  sendJson(response, 400, { schema: "designError", message });
  return true;
}

class ReadFailure {
  constructor(readonly message: string) {}
}

async function readJson(request: IncomingMessage, maxBytes: number): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > maxBytes) return new ReadFailure("Request body is too large.");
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
