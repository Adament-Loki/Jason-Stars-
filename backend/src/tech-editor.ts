import { copyFileSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { applySortNumbers, buildLibrary, categoriesTouched, contentHash, diffFiles, sealPartIds, type FileDiff, type FileMap, type PartMove } from "@jason-stars/engine/research";
import { readLibraryFiles } from "./tech-library.js";

export type EditorChange = { path: string; text: string; hash: string; deleted?: boolean };

export function saveTechFiles(
  root: string,
  changes: readonly EditorChange[],
): { ok: true; backup: string; files: { path: string; text: string }[]; moved: PartMove[] } | { ok: false; status: number; message: string; problems?: string[] } {
  if (changes.length === 0) return { ok: false, status: 400, message: "Nothing to save." };
  const resolved = resolve(root);
  const current = readLibraryFiles(resolved);
  const originals = new Map(current.files.map((file) => [file.relativePath, file.document]));
  const documents = new Map(originals);
  const before = componentTexts(resolved);
  const after = new Map(before);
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
      after.delete(change.path);
      continue;
    }
    const text = change.text.endsWith("\n") ? change.text : `${change.text}\n`;
    try {
      documents.set(change.path, JSON.parse(text) as unknown);
    } catch {
      return { ok: false, status: 400, message: `${change.path} is not valid JSON.` };
    }
    if (change.path.startsWith("components/") && change.path.endsWith(".json")) after.set(change.path, text);
  }
  const sealed = sealPartIds(originals, documents);
  if (!sealed.ok) return { ok: false, status: 400, message: sealed.message };
  for (const move of sealed.moved) after.delete(move.from);
  for (const [path, text] of sealed.texts) {
    if (path.startsWith("components/") && path.endsWith(".json")) after.set(path, text);
  }
  const patched = applySortNumbers(after, categoriesTouched(before, after));
  for (const [path, text] of patched) {
    try {
      documents.set(path, JSON.parse(text) as unknown);
    } catch {
      return { ok: false, status: 400, message: `${path} is not valid JSON.` };
    }
  }
  const built = buildLibrary(
    [...documents.entries()].map(([relativePath, document]) => ({ relativePath, document })),
    "strict",
  );
  if (!built.ok) return { ok: false, status: 400, message: "The library is not valid.", problems: built.problems };
  const writes = new Map<string, string | null>();
  const movedFrom = new Set(sealed.moved.map((move) => move.from));
  for (const change of changes) {
    if (movedFrom.has(change.path)) continue;
    if (change.deleted) writes.set(change.path, null);
    else writes.set(change.path, patched.get(change.path) ?? sealed.texts.get(change.path) ?? (change.text.endsWith("\n") ? change.text : `${change.text}\n`));
  }
  for (const move of sealed.moved) {
    const text = patched.get(move.to) ?? sealed.texts.get(move.to);
    if (text) writes.set(move.to, text);
  }
  for (const [path, text] of patched) {
    if (!writes.has(path)) writes.set(path, text);
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const files: { path: string; text: string }[] = [];
  for (const [path, text] of writes) {
    const full = safeJoin(resolved, path);
    if (!full) continue;
    const existing = readText(full);
    if (existing !== null) {
      const backup = join(resolved, ".history", stamp, path);
      mkdirSync(dirname(backup), { recursive: true });
      copyFileSync(full, backup);
    }
    if (text === null) {
      if (existing !== null) unlinkSync(full);
      continue;
    }
    const temporary = `${full}.tmp`;
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(temporary, text);
    renameSync(temporary, full);
    files.push({ path, text });
  }
  return { ok: true, backup: stamp, files, moved: sealed.moved };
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

function componentTexts(root: string): Map<string, string> {
  const texts = new Map<string, string>();
  for (const file of readLibraryFiles(root).files) {
    if (!file.relativePath.startsWith("components/") || !file.relativePath.endsWith(".json")) continue;
    const full = safeJoin(root, file.relativePath);
    if (!full) continue;
    const text = readText(full);
    if (text !== null) texts.set(file.relativePath, text);
  }
  return texts;
}

function readText(path: string): string | null {
  if (!statSync(path, { throwIfNoEntry: false })?.isFile()) return null;
  return readFileSync(path, "utf8");
}
