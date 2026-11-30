import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import {
  SCHEMA_VERSION,
  errorDocument,
  parseUniverseRequest,
  type ErrorDocument,
  type UniverseCatalog,
  type UniverseSnapshot,
} from "@jason-stars/contracts";
import { UniverseInputError, createUniverse, listUniverseSizes } from "@jason-stars/engine";
import { UniverseStore } from "./store.js";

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

export function createUniverseServer(options: { store?: UniverseStore; staticRoot?: string } = {}) {
  const store = options.store ?? new UniverseStore();
  const staticRoot = options.staticRoot === undefined ? undefined : resolve(options.staticRoot);

  const server = createServer((request, response) => {
    void handle(request, response, store, staticRoot).catch((error: unknown) => {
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

  return { server, store };
}

async function handle(
  request: IncomingMessage,
  response: ServerResponse,
  store: UniverseStore,
  staticRoot: string | undefined,
): Promise<void> {
  const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;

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

  if (request.method !== "GET" && request.method !== "HEAD") {
    sendJson(response, 405, errorDocument("invalidMessage", "notFound"));
    return;
  }

  if (staticRoot && (await serveStatic(request, response, staticRoot, path))) return;

  sendJson(response, 404, errorDocument("invalidMessage", "notFound"));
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
    const generated = createUniverse(parsed.value);
    store.commit(generated.universe);
    sendJson(response, 200, generated.universe);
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

function sendJson(
  response: ServerResponse,
  status: number,
  body: ErrorDocument | UniverseCatalog | UniverseSnapshot | unknown,
): void {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(payload),
  });
  response.end(payload);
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

function writeBytes(response: ServerResponse, head: boolean, body: Buffer, contentType: string): void {
  response.writeHead(200, {
    "content-type": contentType,
    "content-length": body.length,
    "x-content-type-options": "nosniff",
  });
  response.end(head ? undefined : body);
}
