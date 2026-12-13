import type { HullPack, HullPackHull } from "@jason-stars/contracts";
import { FIELDS, emptyLevels } from "../research/fields.js";
import type { HullLayout, LibraryFile, TechPart } from "../research/library.js";
import { sha256Hex } from "./sha256.js";

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function validateHullPack(
  body: unknown,
  slotTypes: readonly string[],
): { ok: true; pack: HullPack } | { ok: false; problems: string[] } {
  const problems: string[] = [];
  const source = record(body);
  if (!source) return { ok: false, problems: ["Pack must be an object."] };
  if (source.kind !== "hull-pack") problems.push("Pack kind must be hull-pack.");
  const id = typeof source.id === "string" ? source.id : "";
  const name = typeof source.name === "string" ? source.name.trim() : "";
  if (!SLUG.test(id)) problems.push("Pack id must be a slug.");
  if (name.length < 1 || name.length > 48) problems.push("Pack name must be 1 to 48 characters.");
  if (!Array.isArray(source.hulls)) {
    problems.push("Pack hulls must be a list.");
    return { ok: false, problems };
  }
  const hulls: HullPackHull[] = [];
  const seen = new Set<string>();
  for (const item of source.hulls) {
    const hull = record(item);
    const document = hull?.document ?? item;
    const checked = validateHullDocument(document, slotTypes);
    if (!checked.ok) {
      problems.push(...checked.problems);
      continue;
    }
    if (seen.has(checked.hull.id)) problems.push(`Duplicate hull id ${checked.hull.id}.`);
    seen.add(checked.hull.id);
    hulls.push(checked.hull);
  }
  if (problems.length > 0) return { ok: false, problems };
  return { ok: true, pack: { id, name, hulls } };
}

export function validateHullDocument(
  body: unknown,
  slotTypes: readonly string[],
): { ok: true; hull: HullPackHull } | { ok: false; problems: string[] } {
  const problems: string[] = [];
  const source = record(body);
  if (!source) return { ok: false, problems: ["Hull must be an object."] };
  const id = typeof source.id === "string" ? source.id : "";
  const name = typeof source.name === "string" ? source.name.trim() : "";
  if (!SLUG.test(id)) problems.push("Hull id must be a slug.");
  if (name.length < 3 || name.length > 32) problems.push("Class name must be 3 to 32 characters.");
  if (source.origin !== "custom") problems.push("Pack hull origin must be custom.");
  if (source.category !== "ShipHull" && source.category !== "StarbaseHull") problems.push("Hull category must be ShipHull or StarbaseHull.");
  const slots = Array.isArray(source.slots) ? source.slots : null;
  if (!slots || slots.length === 0) problems.push("Hull needs at least one slot.");
  const parsedSlots: { type: string; count: number; required: boolean }[] = [];
  for (const slot of slots ?? []) {
    const row = record(slot);
    const type = typeof row?.type === "string" ? row.type : "";
    const count = typeof row?.count === "number" ? row.count : 0;
    if (!slotTypes.includes(type)) problems.push(`Unknown slot type ${type || "(blank)"}.`);
    if (!Number.isInteger(count) || count < 1) problems.push(`Slot ${type} count must be a positive integer.`);
    parsedSlots.push({ type, count, required: row?.required === true });
  }
  const layout = record(source.layout);
  const positions = layout && Array.isArray(layout.slotPositions) ? layout.slotPositions : null;
  if (!layout || layout.unit !== "cell" || layout.source !== "custom" || !positions) {
    problems.push("Layout source must be custom, with one position per slot.");
  } else if (positions.length !== parsedSlots.length) {
    problems.push("Layout positions must match the slot list.");
  } else if (overlaps(positions)) {
    problems.push("Layout tiles overlap.");
  }
  if (typeof source.mass !== "number" || source.mass < 0) problems.push("Mass must be a number.");
  const cost = record(source.cost);
  for (const key of ["resources", "ironium", "boranium", "germanium"]) {
    if (typeof cost?.[key] !== "number") problems.push(`Cost ${key} must be a number.`);
  }
  if (problems.length > 0) return { ok: false, problems };
  return { ok: true, hull: { id, name, document: source } };
}

export function packToLibraryFiles(pack: HullPack): LibraryFile[] {
  return pack.hulls.map((hull) => ({
    relativePath: `hull-packs/${pack.id}/${hull.id}.json`,
    document: hull.document,
  }));
}

export function hullPackHash(pack: HullPack): string {
  return sha256Hex(new TextEncoder().encode(canonical(pack)));
}

export function partFromHull(document: unknown): TechPart | null {
  const source = record(document);
  if (!source || typeof source.id !== "string" || typeof source.name !== "string") return null;
  const slots = Array.isArray(source.slots)
    ? source.slots.flatMap((slot) => {
        const row = record(slot);
        if (!row || typeof row.type !== "string" || typeof row.count !== "number") return [];
        return [{ type: row.type, count: row.count, required: row.required === true }];
      })
    : [];
  const cost = record(source.cost);
  const layout = readPackLayout(source.layout, slots.length);
  const stats = record(source.stats) ?? {};
  return {
    id: source.id,
    name: source.name,
    description: typeof source.description === "string" ? source.description : source.name,
    category: source.category === "StarbaseHull" ? "StarbaseHull" : "ShipHull",
    kind: "hull",
    relativePath: `hull-packs/${source.id}.json`,
    slotType: null,
    image: typeof source.image === "string" ? source.image : "",
    techLevel: levels(source.techLevel),
    techByPRT: {},
    requiresPRT: strings(source.requiresPRT),
    bannedPRT: strings(source.bannedPRT),
    requiresLRT: strings(source.requiresLRT),
    bannedLRT: strings(source.bannedLRT),
    cost: {
      resources: number(cost?.resources),
      ironium: number(cost?.ironium),
      boranium: number(cost?.boranium),
      germanium: number(cost?.germanium),
    },
    mass: number(source.mass),
    stats,
    acquisition: "research",
    mtOnly: false,
    origin: "custom",
    verified: false,
    needsReview: [],
    techSource: "manual",
    allowedHulls: [],
    bannedHulls: [],
    minHullSizeRank: null,
    maxHullSizeRank: null,
    engineRole: null,
    constituents: [],
    combination: null,
    sizeClass: typeof source.sizeClass === "string" ? source.sizeClass : null,
    sizeRank: typeof source.sizeRank === "number" ? source.sizeRank : null,
    maneuverEngineSlot: slots.some((slot) => slot.type === "ManeuverEngine"),
    slots,
    layout,
    sortNumber: 0,
    document: source,
  };
}

function readPackLayout(value: unknown, count: number): HullLayout | null {
  const source = record(value);
  if (!source || !Array.isArray(source.slotPositions)) return null;
  const slotPositions = source.slotPositions.flatMap((point) => {
    const row = record(point);
    if (!row || typeof row.x !== "number" || typeof row.y !== "number") return [];
    return [{ x: row.x, y: row.y }];
  });
  if (slotPositions.length !== count) return null;
  const sourceName = source.source === "custom" || source.source === "craig-stars" || source.source === "invented" ? source.source : "custom";
  return {
    unit: "cell",
    slotPositions,
    cargo: rect(source.cargo),
    spaceDock: rect(source.spaceDock),
    source: sourceName,
  };
}

function rect(value: unknown): HullLayout["cargo"] {
  const source = record(value);
  if (!source) return null;
  if (typeof source.x !== "number" || typeof source.y !== "number" || typeof source.w !== "number" || typeof source.h !== "number") return null;
  return { x: source.x, y: source.y, w: source.w, h: source.h, round: source.round === true };
}

function overlaps(positions: unknown[]): boolean {
  const boxes = positions.flatMap((point) => {
    const row = record(point);
    if (!row || typeof row.x !== "number" || typeof row.y !== "number") return [];
    return [{ x: row.x, y: row.y }];
  });
  for (let left = 0; left < boxes.length; left += 1) {
    for (let right = left + 1; right < boxes.length; right += 1) {
      const a = boxes[left];
      const b = boxes[right];
      if (!a || !b) continue;
      if (Math.abs(a.x - b.x) < 1 - 0.03 && Math.abs(a.y - b.y) < 1 - 0.03) return true;
    }
  }
  return false;
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => canonical(item)).join(",")}]`;
  if (value && typeof value === "object") {
    const source = value as Record<string, unknown>;
    const keys = Object.keys(source).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonical(source[key])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function levels(value: unknown): TechPart["techLevel"] {
  const source = record(value);
  const next = emptyLevels();
  for (const field of FIELDS) {
    const level = source?.[field];
    next[field] = typeof level === "number" ? level : 0;
  }
  return next;
}

function strings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function number(value: unknown): number {
  return typeof value === "number" ? value : 0;
}

function record(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}
