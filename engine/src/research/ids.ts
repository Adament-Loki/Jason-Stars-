const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type PartMove = { from: string; to: string };

export function sealPartIds(
  originals: ReadonlyMap<string, unknown>,
  documents: Map<string, unknown>,
): { ok: true; texts: Map<string, string>; moved: PartMove[] } | { ok: false; message: string } {
  const used = new Set<string>();
  for (const path of documents.keys()) {
    if (!isPart(path) || !originals.has(path)) continue;
    const id = storedId(originals.get(path)) ?? stem(path);
    if (id) used.add(id);
  }
  const texts = new Map<string, string>();
  const moved: PartMove[] = [];
  const paths = [...documents.keys()];
  for (const path of paths) {
    if (!isPart(path) || !originals.has(path)) continue;
    const id = storedId(originals.get(path)) ?? stem(path);
    if (!id) return { ok: false, message: `${path} has no id to keep.` };
    const sealed = writeId(documents.get(path), path, id);
    if (!sealed) return { ok: false, message: `${path} is not valid JSON.` };
    documents.set(path, sealed.document);
    if (sealed.text !== null) texts.set(path, sealed.text);
  }
  for (const path of paths) {
    if (!isPart(path) || originals.has(path) || !documents.has(path)) continue;
    const current = documents.get(path);
    const name = partName(current);
    const base = name ? slugify(name) : "";
    if (!base) return { ok: false, message: `${path} needs a name so an id can be assigned.` };
    const id = uniqueId(base, used, documents, path);
    used.add(id);
    const sealed = writeId(current, path, id);
    if (!sealed) return { ok: false, message: `${path} is not valid JSON.` };
    const nextPath = `${directory(path)}${id}.json`;
    documents.delete(path);
    documents.set(nextPath, sealed.document);
    const text = sealed.text ?? `${JSON.stringify(sealed.document, null, 2)}\n`;
    if (sealed.text !== null || nextPath !== path) texts.set(nextPath, text);
    if (nextPath !== path) moved.push({ from: path, to: nextPath });
  }
  return { ok: true, texts, moved };
}

function isPart(path: string): boolean {
  return (path.startsWith("components/") || path.startsWith("hulls/")) && path.endsWith(".json");
}

function storedId(document: unknown): string | null {
  if (!document || typeof document !== "object") return null;
  const id = (document as { id?: unknown }).id;
  return typeof id === "string" && SLUG.test(id) ? id : null;
}

function stem(path: string): string | null {
  const name = path.slice(path.lastIndexOf("/") + 1, -".json".length);
  return SLUG.test(name) ? name : null;
}

function partName(document: unknown): string | null {
  if (!document || typeof document !== "object") return null;
  const name = (document as { name?: unknown }).name;
  return typeof name === "string" && name.trim() ? name : null;
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function uniqueId(base: string, used: ReadonlySet<string>, documents: ReadonlyMap<string, unknown>, path: string): string {
  let suffix = 1;
  let id = base;
  while (taken(id, used, documents, path)) {
    suffix += 1;
    id = `${base}-${suffix}`;
  }
  return id;
}

function taken(id: string, used: ReadonlySet<string>, documents: ReadonlyMap<string, unknown>, path: string): boolean {
  if (used.has(id)) return true;
  const target = `${directory(path)}${id}.json`;
  return documents.has(target) && target !== path;
}

function directory(path: string): string {
  return path.slice(0, path.lastIndexOf("/") + 1);
}

function writeId(
  document: unknown,
  path: string,
  id: string,
): { document: unknown; text: string | null } | null {
  if (!document || typeof document !== "object" || Array.isArray(document)) return null;
  const record = document as Record<string, unknown>;
  const image = `${path.startsWith("hulls/") ? "images/hulls" : "images/components"}/${id}.png`;
  if (record.id === id && record.image === image) return { document, text: null };
  const next = { ...record, id, image };
  return { document: next, text: `${JSON.stringify(next, null, 2)}\n` };
}
