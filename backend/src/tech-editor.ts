import { copyFileSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { buildLibrary, contentHash, diffFiles, type FileDiff, type FileMap } from "@jason-stars/engine/research";
import { readLibraryFiles } from "./tech-library.js";

export type EditorChange = { path: string; text: string; hash: string; deleted?: boolean };

export function saveTechFiles(root: string, changes: readonly EditorChange[]): { ok: true; backup: string } | { ok: false; status: number; message: string; problems?: string[] } {
  if (changes.length === 0) return { ok: false, status: 400, message: "Nothing to save." };
  const resolved = resolve(root);
  const current = readLibraryFiles(resolved);
  const documents = new Map(current.files.map((file) => [file.relativePath, file.document]));
  for (const change of changes) {
    const full = safeJoin(resolved, change.path);
    if (!full) return { ok: false, status: 400, message: "That path is outside the tech library." };
    const existing = readText(full);
    const expected = existing === null ? "" : contentHash(existing);
    if (expected !== change.hash) {
      return { ok: false, status: 409, message: `${change.path} changed on disk. Reload or overwrite.` };
    }
    if (change.deleted) {
      documents.delete(change.path);
      continue;
    }
    try {
      documents.set(change.path, JSON.parse(change.text) as unknown);
    } catch {
      return { ok: false, status: 400, message: `${change.path} is not valid JSON.` };
    }
  }
  const built = buildLibrary(
    [...documents.entries()].map(([relativePath, document]) => ({ relativePath, document })),
    "strict",
  );
  if (!built.ok) return { ok: false, status: 400, message: "The library is not valid.", problems: built.problems };
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  for (const change of changes) {
    const full = safeJoin(resolved, change.path);
    if (!full) continue;
    const existing = readText(full);
    if (existing !== null) {
      const backup = join(resolved, ".history", stamp, change.path);
      mkdirSync(dirname(backup), { recursive: true });
      copyFileSync(full, backup);
    }
    if (change.deleted) {
      if (existing !== null) unlinkSync(full);
      continue;
    }
    const temporary = `${full}.tmp`;
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(temporary, change.text.endsWith("\n") ? change.text : `${change.text}\n`);
    renameSync(temporary, full);
  }
  return { ok: true, backup: stamp };
}

export function importDiff(root: string, incoming: FileMap): FileDiff[] {
  const current: FileMap = {};
  for (const file of readLibraryFiles(resolve(root)).files) {
    const full = safeJoin(resolve(root), file.relativePath);
    if (!full) continue;
    const text = readText(full);
    if (text !== null) current[file.relativePath] = text;
  }
  return diffFiles(current, incoming);
}

function safeJoin(root: string, relativePath: string): string | null {
  if (!relativePath || relativePath.includes("..") || relativePath.startsWith("/") || relativePath.includes("\\")) return null;
  const full = resolve(root, relativePath);
  const base = root.endsWith(sep) ? root : root + sep;
  if (full !== root && !full.startsWith(base)) return null;
  return full;
}

function readText(path: string): string | null {
  if (!statSync(path, { throwIfNoEntry: false })?.isFile()) return null;
  return readFileSync(path, "utf8");
}
