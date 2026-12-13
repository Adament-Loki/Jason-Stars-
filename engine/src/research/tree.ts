import type { ResearchConfig } from "./config.js";
import { combinedTraitGates, discountedCost, requirementLevels } from "./combined.js";
import { levelCost, sumLevels, type CostTable } from "./costs.js";
import { FIELD_LABEL, FIELDS, type Field } from "./fields.js";
import type { TechCost, TechPart, TechRegistry } from "./library.js";
import type { ResearchProfile } from "./profile.js";
import type { ResearchState } from "./turn.js";

export type PartAvailability = "researched" | "soon" | "locked" | "special";

export type CatalogEntry = {
  id: string;
  name: string;
  category: string;
  group: string;
  description: string;
  available: boolean;
  reason: string | null;
  state: PartAvailability;
  researchable: boolean;
  required: Record<Field, number>;
  missing: Record<Field, number>;
  missingLevels: number;
  combined: boolean;
  planetary: boolean;
  multi: boolean;
  mt: boolean;
  fresh: boolean;
  sortNumber: number;
  image: string;
};

export type PartDetail = CatalogEntry & {
  mass: number;
  cost: TechCost;
  discounted: TechCost;
  stats: { label: string; value: string }[];
  hullRules: string[];
  path: {
    resources: number;
    turns: number | null;
    steps: { field: Field; label: string; from: number; to: number }[];
  };
};

export type TreeQuery = {
  field?: Field;
  category?: string;
  state?: PartAvailability;
  text?: string;
  showUnusable: boolean;
  combinedOnly: boolean;
  planetaryOnly: boolean;
};

const GROUP_LABEL: Record<string, string> = {
  Armor: "Armor",
  Shield: "Shields",
  BeamWeapon: "Beam Weapons",
  Torpedo: "Torpedoes",
  Bomb: "Bombs",
  Engine: "Engines",
  Scanner: "Scanners",
  Electrical: "Electrical",
  Mechanical: "Mechanical",
  MineLayer: "Mine Layers",
  MineRobot: "Mining Robots",
  Orbital: "Orbital",
  PlanetaryDefense: "Planetary Defenses",
  PlanetaryScanner: "Planetary Scanners",
  Terraforming: "Terraforming",
  Planetary: "Planetary",
  ShipHull: "Ship Hulls",
  StarbaseHull: "Starbase Hulls",
};

export function raceCodes(lrts: readonly string[], traitMap: Readonly<Record<string, readonly string[]>>): Set<string> {
  const codes = new Set<string>();
  for (const lrt of lrts) {
    const mapped = traitMap[lrt];
    if (mapped) for (const code of mapped) codes.add(code);
    else codes.add(lrt);
  }
  return codes;
}

export function buildCatalog(options: {
  registry: TechRegistry;
  profile: ResearchProfile;
  state: ResearchState;
  held?: ReadonlySet<string>;
  fresh?: ReadonlySet<string>;
}): CatalogEntry[] {
  const codes = raceCodes(options.profile.lrts, options.registry.traitMap);
  const lookup = (id: string) => options.registry.parts.get(id);
  return [...options.registry.parts.values()].map((part) =>
    catalogEntry(part, {
      prt: options.profile.prt,
      codes,
      levels: options.state.level,
      config: options.registry.config,
      lookup,
      held: options.held ?? new Set<string>(),
      fresh: options.fresh?.has(part.id) ?? false,
    }),
  );
}

export function partDetail(options: {
  registry: TechRegistry;
  profile: ResearchProfile;
  state: ResearchState;
  partId: string;
  held?: ReadonlySet<string>;
  fresh?: ReadonlySet<string>;
}): PartDetail | null {
  const part = options.registry.parts.get(options.partId);
  if (!part) return null;
  const entry = buildCatalog({
    registry: options.registry,
    profile: options.profile,
    state: options.state,
    ...(options.held ? { held: options.held } : {}),
    ...(options.fresh ? { fresh: options.fresh } : {}),
  }).find((item) => item.id === part.id);
  if (!entry) return null;
  const factors = options.profile.factors;
  return {
    ...entry,
    mass: part.mass,
    cost: part.cost,
    discounted: {
      resources: discountedCost(part.cost.resources, options.state.level.miniaturization, options.registry.config),
      ironium: discountedCost(part.cost.ironium, options.state.level.miniaturization, options.registry.config),
      boranium: discountedCost(part.cost.boranium, options.state.level.miniaturization, options.registry.config),
      germanium: discountedCost(part.cost.germanium, options.state.level.miniaturization, options.registry.config),
    },
    stats: statLines(part),
    hullRules: hullRules(part),
    path: pathToPart({
      required: entry.required,
      state: options.state,
      costs: options.registry.costs,
      config: options.registry.config,
      factors,
      slowTech: options.profile.slowTech,
    }),
  };
}

export function filterCatalog(entries: readonly CatalogEntry[], query: TreeQuery): CatalogEntry[] {
  const text = query.text?.trim().toLowerCase() ?? "";
  return entries.filter((entry) => {
    if (!entry.available && !query.showUnusable) return false;
    if (query.combinedOnly && !entry.combined) return false;
    if (query.planetaryOnly && !entry.planetary) return false;
    if (query.category && entry.group !== query.category && entry.category !== query.category) return false;
    if (query.state && entry.state !== query.state) return false;
    if (query.field && (entry.required[query.field] ?? 0) <= 0) return false;
    if (text && !entry.name.toLowerCase().includes(text) && !entry.id.includes(text)) return false;
    return true;
  });
}

export function pathToPart(options: {
  required: Record<Field, number>;
  state: ResearchState;
  costs: CostTable;
  config: ResearchConfig;
  factors: Record<Field, number>;
  slowTech: boolean;
}): PartDetail["path"] {
  const levels = { ...options.state.level };
  let resources = 0;
  const steps = FIELDS.filter((field) => (options.required[field] ?? 0) > (options.state.level[field] ?? 0)).map((field) => ({
    field,
    label: FIELD_LABEL[field],
    from: options.state.level[field] ?? 0,
    to: options.required[field] ?? 0,
  }));
  let guard = 0;
  while (guard < 400) {
    guard += 1;
    let bought = false;
    for (const field of FIELDS) {
      const goal = options.required[field] ?? 0;
      if ((levels[field] ?? 0) >= goal || (levels[field] ?? 0) >= options.config.maxLevel) continue;
      resources += levelCost({
        costs: options.costs,
        config: options.config,
        nextLevel: (levels[field] ?? 0) + 1,
        totalLevels: sumLevels(levels),
        factor: options.factors[field] ?? 1,
        slowTech: options.slowTech,
      });
      levels[field] = (levels[field] ?? 0) + 1;
      bought = true;
      break;
    }
    if (!bought) break;
  }
  return { resources, turns: estimateTurns(options), steps };
}

function catalogEntry(
  part: TechPart,
  options: {
    prt: string;
    codes: ReadonlySet<string>;
    levels: Record<Field, number>;
    config: ResearchConfig;
    lookup: (id: string) => TechPart | undefined;
    held: ReadonlySet<string>;
    fresh: boolean;
  },
): CatalogEntry {
  const required = requirementLevels(part, options.lookup, options.prt);
  const missing = emptyMissing();
  let missingLevels = 0;
  for (const field of FIELDS) {
    const gap = Math.max(0, (required[field] ?? 0) - (options.levels[field] ?? 0));
    missing[field] = gap;
    missingLevels += gap;
  }
  const gates = combinedTraitGates(part, options.lookup);
  const gate = gateReason(part, gates, options.prt, options.codes);
  const researchable = isResearchable(part, options.config);
  let state: PartAvailability;
  if (missingLevels === 0) state = "researched";
  else if (!researchable && !options.held.has(part.id)) state = "special";
  else if (missingLevels <= options.config.availableSoonThreshold) state = "soon";
  else state = "locked";
  const needed = FIELDS.filter((field) => (required[field] ?? 0) > 0);
  return {
    id: part.id,
    name: part.name,
    category: part.category,
    group: GROUP_LABEL[part.category] ?? part.category,
    sortNumber: part.kind === "component" ? part.sortNumber : (part.sizeRank ?? 0),
    description: part.description,
    available: gate === null,
    reason: gate,
    state,
    researchable,
    required,
    missing,
    missingLevels,
    combined: part.constituents.length > 0,
    planetary: (required.planetary ?? 0) > 0,
    multi: needed.length > 1,
    mt: part.acquisition === "mysteryTrader",
    fresh: options.fresh,
    image: part.image,
  };
}

export function partAvailability(
  part: TechPart,
  options: {
    prt: string;
    codes: ReadonlySet<string>;
    levels: Record<Field, number>;
    config: ResearchConfig;
    lookup: (id: string) => TechPart | undefined;
    held: ReadonlySet<string>;
    ignoreTech?: boolean;
    ignoreTraits?: boolean;
  },
): { available: boolean; missing: Record<Field, number>; reason: string | null } {
  const required = requirementLevels(part, options.lookup, options.prt);
  const missing = emptyMissing();
  let missingLevels = 0;
  for (const field of FIELDS) {
    const gap = Math.max(0, (required[field] ?? 0) - (options.levels[field] ?? 0));
    missing[field] = gap;
    missingLevels += gap;
  }
  const gates = combinedTraitGates(part, options.lookup);
  const gate = options.ignoreTraits ? null : gateReason(part, gates, options.prt, options.codes);
  const researchable = isResearchable(part, options.config);
  const held = options.held.has(part.id);
  if (!researchable && !held) {
    return { available: false, missing, reason: "Mystery Trader only" };
  }
  if (gate) return { available: false, missing, reason: gate };
  if (!options.ignoreTech && missingLevels > 0) {
    const field = FIELDS.find((item) => (missing[item] ?? 0) > 0) ?? "energy";
    const have = options.levels[field] ?? 0;
    const need = required[field] ?? 0;
    return { available: false, missing, reason: `Needs ${field} ${need} (have ${have}).` };
  }
  return { available: true, missing, reason: null };
}

function gateReason(
  part: TechPart,
  gates: { requiresLRT: readonly string[]; bannedLRT: readonly string[] },
  prt: string,
  codes: ReadonlySet<string>,
): string | null {
  if (part.requiresPRT.length > 0 && !part.requiresPRT.includes(prt)) return `Requires PRT: ${part.requiresPRT.join(", ")}`;
  if (part.bannedPRT.includes(prt)) return `Banned for your race: ${prt}`;
  const banned = gates.bannedLRT.filter((code) => codes.has(code));
  if (banned.length > 0) return `Banned for your race: ${banned.join(", ")}`;
  if (gates.requiresLRT.length > 0 && !gates.requiresLRT.some((code) => codes.has(code))) {
    return `Requires trait: ${gates.requiresLRT.join(", ")}`;
  }
  return null;
}

function isResearchable(part: TechPart, config: ResearchConfig): boolean {
  if (part.mtOnly) return false;
  if (config.mysteryTraderOnly && part.acquisition === "mysteryTrader") return false;
  return true;
}

function estimateTurns(options: {
  required: Record<Field, number>;
  state: ResearchState;
  costs: CostTable;
  config: ResearchConfig;
  factors: Record<Field, number>;
  slowTech: boolean;
}): number | null {
  if (options.state.lastPool <= 0) return null;
  const levels = { ...options.state.level };
  const progress = { ...options.state.progress };
  if (FIELDS.every((field) => (levels[field] ?? 0) >= (options.required[field] ?? 0))) return 0;
  for (let turn = 1; turn <= 500; turn += 1) {
    let moved = false;
    for (const field of FIELDS) {
      if ((levels[field] ?? 0) >= (options.required[field] ?? 0)) continue;
      const share = options.state.lastShares[field] ?? 0;
      if (share <= 0) continue;
      progress[field] = (progress[field] ?? 0) + share;
      moved = true;
    }
    if (!moved) return null;
    let gained = true;
    while (gained) {
      gained = false;
      for (const field of FIELDS) {
        if ((levels[field] ?? 0) >= (options.required[field] ?? 0) || (levels[field] ?? 0) >= options.config.maxLevel) continue;
        const cost = levelCost({
          costs: options.costs,
          config: options.config,
          nextLevel: (levels[field] ?? 0) + 1,
          totalLevels: sumLevels(levels),
          factor: options.factors[field] ?? 1,
          slowTech: options.slowTech,
        });
        const banked = progress[field] ?? 0;
        if (banked < cost) continue;
        progress[field] = banked - cost;
        levels[field] = (levels[field] ?? 0) + 1;
        gained = true;
      }
    }
    if (FIELDS.every((field) => (levels[field] ?? 0) >= (options.required[field] ?? 0))) return turn;
  }
  return null;
}

function statLines(part: TechPart): { label: string; value: string }[] {
  const lines: { label: string; value: string }[] = [];
  for (const [key, value] of Object.entries(part.stats)) {
    if (typeof value === "number" || typeof value === "boolean") lines.push({ label: key, value: String(value) });
  }
  return lines.slice(0, 8);
}

function hullRules(part: TechPart): string[] {
  const rules: string[] = [];
  if (part.allowedHulls.length > 0) rules.push(`Fits ${part.allowedHulls.join(", ")}`);
  if (part.bannedHulls.length > 0) rules.push(`Banned on ${part.bannedHulls.join(", ")}`);
  if (part.minHullSizeRank !== null) rules.push(`Minimum hull size rank ${part.minHullSizeRank}`);
  if (part.maxHullSizeRank !== null) rules.push(`Maximum hull size rank ${part.maxHullSizeRank}`);
  if (part.kind === "hull" && part.maneuverEngineSlot) rules.push("Includes one maneuver-engine slot");
  return rules;
}

function emptyMissing(): Record<Field, number> {
  return {
    energy: 0,
    weapons: 0,
    propulsion: 0,
    construction: 0,
    electronics: 0,
    biotechnology: 0,
    miniaturization: 0,
    planetary: 0,
  };
}
