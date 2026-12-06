export type FileMap = Record<string, string>;
export type HistoryChange = { path: string; previous: string | null };
export type HistoryStep = HistoryChange[];

export type EditorSession = {
  files: FileMap;
  undoStack: HistoryStep[];
  redoStack: HistoryStep[];
};

export type FileDiff = {
  path: string;
  status: "added" | "changed" | "removed";
  before: string | null;
  after: string | null;
};

export function contentHash(text: string): string {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function openEditor(files: FileMap): EditorSession {
  return { files: { ...files }, undoStack: [], redoStack: [] };
}

export function replaceFile(session: EditorSession, path: string, text: string): EditorSession {
  const previous = session.files[path] ?? null;
  if (previous === text) return session;
  return {
    files: { ...session.files, [path]: text },
    undoStack: [...session.undoStack, [{ path, previous }]],
    redoStack: [],
  };
}

export function undoEdit(session: EditorSession): EditorSession {
  const step = session.undoStack[session.undoStack.length - 1];
  if (!step) return session;
  return applyStep(session, step, "undo");
}

export function redoEdit(session: EditorSession): EditorSession {
  const step = session.redoStack[session.redoStack.length - 1];
  if (!step) return session;
  return applyStep(session, step, "redo");
}

export function renamePart(session: EditorSession, oldId: string, newId: string): { ok: true; session: EditorSession } | { ok: false; message: string } {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(newId)) return { ok: false, message: "The new id must be a lowercase slug." };
  const located = findById(session.files, oldId);
  if (!located) return { ok: false, message: `No part has id ${oldId}.` };
  if (findById(session.files, newId)) return { ok: false, message: `${newId} already exists.` };
  const nextPath = `${located.path.slice(0, located.path.lastIndexOf("/") + 1)}${newId}.json`;
  const changes: HistoryStep = [{ path: located.path, previous: located.text }];
  const files = { ...session.files };
  delete files[located.path];
  files[nextPath] = rewriteId(located.text, oldId, newId);
  changes.push({ path: nextPath, previous: null });
  for (const [path, text] of Object.entries(files)) {
    if (path === nextPath) continue;
    const updated = rewriteReferences(text, oldId, newId);
    if (updated === text) continue;
    changes.push({ path, previous: text });
    files[path] = updated;
  }
  return { ok: true, session: { files, undoStack: [...session.undoStack, changes], redoStack: [] } };
}

export function deletePart(session: EditorSession, id: string): { ok: true; session: EditorSession } | { ok: false; message: string } {
  const located = findById(session.files, id);
  if (!located) return { ok: false, message: `No part has id ${id}.` };
  const usedBy: string[] = [];
  for (const [path, text] of Object.entries(session.files)) {
    if (path === located.path) continue;
    if (references(text, id)) usedBy.push(path);
  }
  if (usedBy.length > 0) return { ok: false, message: `${id} is still referenced by ${usedBy[0]}.` };
  const files = { ...session.files };
  delete files[located.path];
  return {
    ok: true,
    session: { files, undoStack: [...session.undoStack, [{ path: located.path, previous: located.text }]], redoStack: [] },
  };
}

export function diffFiles(before: FileMap, after: FileMap): FileDiff[] {
  const paths = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
  const diffs: FileDiff[] = [];
  for (const path of paths) {
    const left = before[path] ?? null;
    const right = after[path] ?? null;
    if (left === right) continue;
    const status = left === null ? "added" : right === null ? "removed" : "changed";
    diffs.push({ path, status, before: left, after: right });
  }
  return diffs;
}

export function stageImport(current: FileMap, incoming: FileMap): { files: FileMap; diff: FileDiff[] } {
  return { files: current, diff: diffFiles(current, incoming) };
}

function applyStep(session: EditorSession, step: HistoryStep, direction: "undo" | "redo"): EditorSession {
  const files = { ...session.files };
  const inverse: HistoryStep = [];
  for (const change of [...step].reverse()) {
    inverse.push({ path: change.path, previous: files[change.path] ?? null });
    if (change.previous === null) delete files[change.path];
    else files[change.path] = change.previous;
  }
  if (direction === "undo") {
    return { files, undoStack: session.undoStack.slice(0, -1), redoStack: [...session.redoStack, inverse] };
  }
  return { files, undoStack: [...session.undoStack, inverse], redoStack: session.redoStack.slice(0, -1) };
}

function findById(files: FileMap, id: string): { path: string; text: string } | null {
  for (const [path, text] of Object.entries(files)) {
    if (!path.endsWith(".json")) continue;
    try {
      const document = JSON.parse(text) as { id?: unknown };
      if (document.id === id) return { path, text };
    } catch {
      continue;
    }
  }
  return null;
}

function rewriteId(text: string, oldId: string, newId: string): string {
  const document = JSON.parse(text) as { id?: string };
  document.id = newId;
  return rewriteReferences(JSON.stringify(document, null, 2) + "\n", oldId, newId);
}

function rewriteReferences(text: string, oldId: string, newId: string): string {
  if (!references(text, oldId)) return text;
  let document: unknown;
  try {
    document = JSON.parse(text);
  } catch {
    return text;
  }
  const record = document as { constituents?: unknown; allowedHulls?: unknown; bannedHulls?: unknown };
  replaceId(record.constituents, oldId, newId);
  replaceId(record.allowedHulls, oldId, newId);
  replaceId(record.bannedHulls, oldId, newId);
  return JSON.stringify(document, null, 2) + "\n";
}

function replaceId(value: unknown, oldId: string, newId: string): void {
  if (!Array.isArray(value)) return;
  for (let index = 0; index < value.length; index += 1) {
    if (value[index] === oldId) value[index] = newId;
  }
}

function references(text: string, id: string): boolean {
  try {
    const document = JSON.parse(text) as { constituents?: unknown; allowedHulls?: unknown; bannedHulls?: unknown };
    return lists(document.constituents, id) || lists(document.allowedHulls, id) || lists(document.bannedHulls, id);
  } catch {
    return false;
  }
}

function lists(value: unknown, id: string): boolean {
  return Array.isArray(value) && value.includes(id);
}
