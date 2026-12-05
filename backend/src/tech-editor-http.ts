import { randomBytes } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { resolve, sep } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { contentHash, type FileMap } from "@jason-stars/engine/research";
import { sendJson } from "./http.js";
import { importDiff, saveTechFiles, type EditorChange } from "./tech-editor.js";
import { readLibraryFiles, type TechLibrary } from "./tech-library.js";

const MAX_BODY_BYTES = 4 * 1024 * 1024;

export function createEditorToken(): string {
  return randomBytes(16).toString("hex");
}

export async function handleTechEditor(
  request: IncomingMessage,
  response: ServerResponse,
  path: string,
  enabled: boolean,
  token: string,
  tech: TechLibrary,
): Promise<boolean> {
  if (!path.startsWith("/api/tech-editor")) return false;
  if (!enabled) {
    sendJson(response, 404, { schema: "researchError", message: "Not found." });
    return true;
  }
  if (request.headers["x-role"] !== "admin") {
    sendJson(response, 403, { schema: "researchError", message: "Admin role required." });
    return true;
  }
  if (path === "/api/tech-editor/session" && request.method === "GET") {
    sendJson(response, 200, { schema: "techEditorSession", csrf: token, files: listFiles(tech.root) });
    return true;
  }
  const write = request.method === "PUT" || request.method === "POST" || request.method === "DELETE";
  if (write && request.headers["x-csrf"] !== token) {
    sendJson(response, 403, { schema: "researchError", message: "CSRF token required." });
    return true;
  }
  if (path === "/api/tech-editor/files" && request.method === "PUT") {
    const body = await readJson(request);
    if (body instanceof ReadFailure) return fail(response, body);
    const changes = readChanges(body);
    if (!changes) {
      sendJson(response, 400, { schema: "researchError", message: "Send the changed files." });
      return true;
    }
    const saved = saveTechFiles(tech.root, changes);
    if (!saved.ok) {
      sendJson(response, saved.status, { schema: "researchError", message: saved.message, problems: saved.problems ?? [] });
      return true;
    }
    tech.reload();
    sendJson(response, 200, { schema: "techEditorSave", backup: saved.backup, files: saved.files, moved: saved.moved });
    return true;
  }
  if (path === "/api/tech-editor/import" && request.method === "POST") {
    const body = await readJson(request);
    if (body instanceof ReadFailure) return fail(response, body);
    const incoming = readIncoming(body);
    if (!incoming) {
      sendJson(response, 400, { schema: "researchError", message: "Send a files object." });
      return true;
    }
    sendJson(response, 200, { schema: "techEditorImport", diff: importDiff(tech.root, incoming) });
    return true;
  }
  sendJson(response, 404, { schema: "researchError", message: "Not found." });
  return true;
}

function listFiles(root: string): { path: string; text: string; hash: string }[] {
  const resolved = resolve(root);
  return readLibraryFiles(resolved).files.flatMap((file) => {
    const full = resolve(resolved, file.relativePath);
    const base = resolved.endsWith(sep) ? resolved : resolved + sep;
    if (!full.startsWith(base) || !statSync(full, { throwIfNoEntry: false })?.isFile()) return [];
    const text = readFileSync(full, "utf8");
    return [{ path: file.relativePath, text, hash: contentHash(text) }];
  });
}

function readChanges(body: unknown): EditorChange[] | null {
  if (!body || typeof body !== "object" || !Array.isArray((body as { files?: unknown }).files)) return null;
  const files = (body as { files: unknown[] }).files;
  const changes: EditorChange[] = [];
  for (const file of files) {
    if (!file || typeof file !== "object") return null;
    const record = file as { path?: unknown; text?: unknown; hash?: unknown };
    if (typeof record.path !== "string" || typeof record.text !== "string" || typeof record.hash !== "string") return null;
    const deleted = (record as { deleted?: unknown }).deleted === true;
    changes.push(deleted ? { path: record.path, text: record.text, hash: record.hash, deleted: true } : { path: record.path, text: record.text, hash: record.hash });
  }
  return changes;
}

function readIncoming(body: unknown): FileMap | null {
  if (!body || typeof body !== "object" || !Array.isArray((body as { files?: unknown }).files)) return null;
  const incoming: FileMap = {};
  for (const file of (body as { files: unknown[] }).files) {
    if (!file || typeof file !== "object") return null;
    const record = file as { path?: unknown; text?: unknown };
    if (typeof record.path !== "string" || typeof record.text !== "string") return null;
    incoming[record.path] = record.text;
  }
  return incoming;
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
