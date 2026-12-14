import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { HullPack } from "@jason-stars/contracts";
import { validateHullPack } from "@jason-stars/engine/design";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export type HullPackStore = {
  list(slotTypes: readonly string[]): HullPack[];
  read(id: string, slotTypes: readonly string[]): HullPack | null;
  create(name: string): HullPack;
  rename(id: string, name: string, slotTypes: readonly string[]): HullPack | null;
  remove(id: string): boolean;
  save(pack: HullPack): void;
  importPack(body: unknown, slotTypes: readonly string[]): { ok: true; pack: HullPack } | { ok: false; problems: string[] };
  writeArt(packId: string, hullId: string, files: { size: 64 | 128 | 512; png: Buffer }[]): string | null;
  readArt(packId: string, relative: string): Buffer | null;
};

export function openHullPacks(directory: string): HullPackStore {
  function ensure(): void {
    mkdirSync(directory, { recursive: true });
  }

  function pathFor(id: string): string {
    return join(directory, `${id}.json`);
  }

  function load(id: string, slotTypes: readonly string[]): HullPack | null {
    let text = "";
    try {
      text = readFileSync(pathFor(id), "utf8");
    } catch {
      return null;
    }
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return null;
    }
    const checked = validateHullPack(body, slotTypes);
    if (!checked.ok) return null;
    return checked.pack;
  }

  return {
    list(slotTypes) {
      const packs: HullPack[] = [];
      let names: string[] = [];
      try {
        names = readdirSync(directory);
      } catch {
        return packs;
      }
      for (const name of names) {
        if (!name.endsWith(".json")) continue;
        const pack = load(name.slice(0, -5), slotTypes);
        if (pack) packs.push(pack);
      }
      packs.sort((left, right) => left.name.localeCompare(right.name));
      return packs;
    },
    read(id, slotTypes) {
      return load(id, slotTypes);
    },
    create(name) {
      const id = slug(name) || "pack";
      const unique = uniqueId(id);
      const pack: HullPack = { id: unique, name: name.trim().slice(0, 48) || "Pack", hulls: [] };
      ensure();
      writeFileSync(pathFor(unique), `${JSON.stringify({ kind: "hull-pack", ...pack }, null, 2)}\n`);
      return pack;
    },
    rename(id, name, slotTypes) {
      const pack = load(id, slotTypes);
      if (!pack) return null;
      pack.name = name.trim().slice(0, 48) || pack.name;
      ensure();
      writeFileSync(pathFor(id), `${JSON.stringify({ kind: "hull-pack", ...pack }, null, 2)}\n`);
      return pack;
    },
    remove(id) {
      try {
        rmSync(pathFor(id), { force: true });
        rmSync(join(directory, id), { recursive: true, force: true });
        return true;
      } catch {
        return false;
      }
    },
    save(pack) {
      ensure();
      writeFileSync(pathFor(pack.id), `${JSON.stringify({ kind: "hull-pack", ...pack }, null, 2)}\n`);
    },
    importPack(body, slotTypes) {
      const checked = validateHullPack(body, slotTypes);
      if (!checked.ok) return checked;
      const id = uniqueId(checked.pack.id);
      const pack = { ...checked.pack, id };
      ensure();
      writeFileSync(pathFor(id), `${JSON.stringify({ kind: "hull-pack", ...pack }, null, 2)}\n`);
      return { ok: true, pack };
    },
    writeArt(packId, hullId, files) {
      const folder = join(directory, packId);
      ensure();
      mkdirSync(join(folder, "128"), { recursive: true });
      mkdirSync(join(folder, "512"), { recursive: true });
      for (const file of files) {
        if (!file.png.subarray(0, 8).equals(PNG)) return null;
        const relative = file.size === 64 ? `${hullId}.png` : file.size === 128 ? `128/${hullId}.png` : `512/${hullId}.png`;
        writeFileSync(join(folder, relative), file.png);
      }
      return `images/hull-packs/${packId}/${hullId}.png`;
    },
    readArt(packId, relative) {
      const file = join(directory, packId, relative);
      const root = join(directory, packId);
      if (file !== root && !file.startsWith(`${root}/`)) return null;
      try {
        return readFileSync(file);
      } catch {
        return null;
      }
    },
  };

  function uniqueId(base: string): string {
    if (!exists(base)) return base;
    for (let index = 2; index < 1000; index += 1) {
      const candidate = `${base}-${index}`;
      if (!exists(candidate)) return candidate;
    }
    return `${base}-x`;
  }

  function exists(id: string): boolean {
    try {
      readFileSync(pathFor(id));
      return true;
    } catch {
      return false;
    }
  }
}

export function pngSha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function decodePng(value: unknown): Buffer | null {
  if (typeof value !== "string" || value.length === 0) return null;
  const bytes = Buffer.from(value, "base64");
  if (bytes.length < 8 || !bytes.subarray(0, 8).equals(PNG)) return null;
  return bytes;
}

function slug(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
}
