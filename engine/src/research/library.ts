import { Ajv2020 } from "ajv/dist/2020.js";
import type { ErrorObject, ValidateFunction } from "ajv";
import { parseDesignConfig, type DesignConfig } from "../design/config.js";
import { asRecord, parseResearchConfig, type ResearchConfig } from "./config.js";
import { parseCostTable, type CostTable } from "./costs.js";
import { CATEGORY_DIR, FIELDS, emptyLevels, isField, type Field } from "./fields.js";

export type LibraryFile = {
  relativePath: string;
  document: unknown;
};

export type LibraryRules = "strict" | "editor";

export type TechCost = {
  resources: number;
  ironium: number;
  boranium: number;
  germanium: number;
};

export type TechPart = {
  id: string;
  name: string;
  description: string;
  category: string;
  kind: "component" | "hull";
  relativePath: string;
  slotType: string | null;
  image: string;
  techLevel: Record<Field, number>;
  techByPRT: Readonly<Record<string, Partial<Record<Field, number>>>>;
  requiresPRT: readonly string[];
  bannedPRT: readonly string[];
  requiresLRT: readonly string[];
  bannedLRT: readonly string[];
  cost: TechCost;
  mass: number;
  stats: Readonly<Record<string, unknown>>;
  acquisition: string;
  mtOnly: boolean;
  origin: string;
  verified: boolean;
  needsReview: readonly string[];
  techSource: string | null;
  allowedHulls: readonly string[];
  bannedHulls: readonly string[];
  minHullSizeRank: number | null;
  maxHullSizeRank: number | null;
  engineRole: "travel" | "maneuver" | null;
  constituents: readonly string[];
  combination: { costPremium: number; cloakCap: number; jammerCap: number } | null;
  sizeClass: string | null;
  sizeRank: number | null;
  maneuverEngineSlot: boolean;
  slots: readonly { type: string; count: number; required: boolean }[];
  layout: HullLayout | null;
  sortNumber: number;
  document: unknown;
};

export type HullLayout = {
  unit: "cell";
  slotPositions: readonly { x: number; y: number }[];
  cargo: { x: number; y: number; w: number; h: number; round: boolean } | null;
  spaceDock: { x: number; y: number; w: number; h: number; round: boolean } | null;
  source: "craig-stars" | "invented" | "custom";
};

export type TechRegistry = {
  components: ReadonlyMap<string, TechPart>;
  hulls: ReadonlyMap<string, TechPart>;
  parts: ReadonlyMap<string, TechPart>;
  byCategory: ReadonlyMap<string, readonly TechPart[]>;
  byFieldLevel: Readonly<Record<Field, ReadonlyMap<number, readonly string[]>>>;
  slotTypes: Readonly<Record<string, readonly string[]>>;
  costs: CostTable;
  config: ResearchConfig;
  traitMap: Readonly<Record<string, readonly string[]>>;
  designConfig: DesignConfig | null;
  componentCount: number;
  hullCount: number;
};

export type LibraryBuild =
  | { ok: true; registry: TechRegistry; warnings: string[] }
  | { ok: false; problems: string[]; warnings: string[] };

const validatorCache = new Map<string, ValidateFunction>();

export function buildLibrary(files: readonly LibraryFile[], rules: LibraryRules = "strict"): LibraryBuild {
  const problems: string[] = [];
  const warnings: string[] = [];
  const byPath = new Map(files.map((file) => [normalizePath(file.relativePath), file.document]));

  const configDoc = byPath.get("research.config.json");
  const designDoc = byPath.get("design.config.json");
  const costsDoc = byPath.get("research-costs.json");
  const slotsDoc = byPath.get("slot-types.json");
  const traitDoc = byPath.get("trait-map.json");
  const componentSchema = byPath.get("schema/component.schema.json");
  const hullSchema = byPath.get("schema/hull.schema.json");
  if (configDoc === undefined) problems.push("research.config.json missing");
  if (costsDoc === undefined) problems.push("research-costs.json missing");
  if (slotsDoc === undefined) problems.push("slot-types.json missing");
  if (traitDoc === undefined) problems.push("trait-map.json missing");
  if (componentSchema === undefined) problems.push("schema/component.schema.json missing");
  if (hullSchema === undefined) problems.push("schema/hull.schema.json missing");

  const configResult = configDoc === undefined ? null : parseResearchConfig(configDoc);
  if (configResult && !configResult.ok) problems.push(...configResult.problems);
  const costsResult = costsDoc === undefined ? null : parseCostTable(costsDoc);
  if (costsResult && !costsResult.ok) problems.push(...costsResult.problems);
  const slotTypes = slotsDoc === undefined ? null : parseSlotTypes(slotsDoc, problems);
  const traitMap = traitDoc === undefined ? null : parseTraitMap(traitDoc, problems);
  const designResult = designDoc === undefined ? null : parseDesignConfig(designDoc);
  if (designResult && !designResult.ok) problems.push(...designResult.problems);

  const components = new Map<string, TechPart>();
  const hulls = new Map<string, TechPart>();
  if (componentSchema !== undefined && hullSchema !== undefined) {
    const validateComponent = compileSchema(componentSchema, "component", problems);
    const validateHull = compileSchema(hullSchema, "hull", problems);
    for (const file of files) {
      const relativePath = normalizePath(file.relativePath);
      if (relativePath.startsWith("components/") && relativePath.endsWith(".json")) {
        readPart(file, relativePath, "component", validateComponent, components, hulls, problems);
      } else if (relativePath.startsWith("hulls/") && relativePath.endsWith(".json")) {
        readPart(file, relativePath, "hull", validateHull, components, hulls, problems);
      }
    }
  }

  const config = configResult && configResult.ok ? configResult.config : null;
  const costs = costsResult && costsResult.ok ? costsResult.costs : null;
  if (config && costs && slotTypes && traitMap) {
    crossCheck(components, hulls, slotTypes, config, rules, problems, warnings);
    if (!components.has(config.propulsion.startingEngineId)) {
      problems.push("starting engine id unknown");
    }
  }

  if (problems.length > 0 || !config || !costs || !slotTypes || !traitMap) {
    return { ok: false, problems, warnings };
  }

  return {
    ok: true,
    warnings,
    registry: finishRegistry(
      components,
      hulls,
      slotTypes,
      costs,
      config,
      traitMap,
      designResult && designResult.ok ? designResult.config : null,
    ),
  };
}

function normalizePath(relativePath: string): string {
  return relativePath.replaceAll("\\", "/").replace(/^\.\//, "");
}

function compileSchema(schema: unknown, label: string, problems: string[]): ValidateFunction | null {
  const record = asRecord(schema);
  const id = typeof record?.$id === "string" ? record.$id : label;
  const cached = validatorCache.get(id);
  if (cached) return cached;
  try {
    const ajv = new Ajv2020({ allErrors: true, strict: false, validateSchema: false });
    const validate = ajv.compile(schema as object);
    validatorCache.set(id, validate);
    return validate;
  } catch (error) {
    const message = error instanceof Error ? error.message : "schema failed to compile";
    problems.push(`${label} schema failed to compile: ${message}`);
    return null;
  }
}

function readPart(
  file: LibraryFile,
  relativePath: string,
  kind: "component" | "hull",
  validate: ValidateFunction | null,
  components: Map<string, TechPart>,
  hulls: Map<string, TechPart>,
  problems: string[],
): void {
  if (!validate) {
    problems.push(`${relativePath}: schema did not compile`);
    return;
  }
  if (!validate(file.document)) {
    for (const error of validate.errors ?? []) problems.push(schemaMessage(relativePath, error));
    return;
  }
  const source = asRecord(file.document);
  if (!source) {
    problems.push(`${relativePath}: must be an object`);
    return;
  }
  const part = toPart(source, relativePath, kind, problems);
  if (!part) return;
  const stem = relativePath.slice(relativePath.lastIndexOf("/") + 1, -".json".length);
  if (stem !== part.id) problems.push(`${relativePath}: file name != id ${part.id}`);
  if (kind === "component") {
    const folder = relativePath.split("/")[1] ?? "";
    const want = part.constituents.length > 0 ? "combined" : (CATEGORY_DIR[part.category] ?? "?");
    if (folder !== want) problems.push(`${relativePath}: folder should be ${want}`);
    const image = `images/components/${part.id}.png`;
    if (part.image !== image) problems.push(`${part.id}: image path`);
  } else {
    const image = `images/hulls/${part.id}.png`;
    if (part.image !== image) problems.push(`${part.id}: image path`);
  }
  if (components.has(part.id) || hulls.has(part.id)) problems.push(`duplicate id ${part.id}`);
  if (kind === "component") components.set(part.id, part);
  else hulls.set(part.id, part);
}

function schemaMessage(relativePath: string, error: ErrorObject): string {
  const pointer = error.instancePath.replace(/^\//, "").replaceAll("/", "/") || "(item)";
  const text = error.message ?? "invalid";
  return `${relativePath}: ${pointer}: ${text}`;
}

function toPart(
  source: Record<string, unknown>,
  relativePath: string,
  kind: "component" | "hull",
  problems: string[],
): TechPart | null {
  const id = typeof source.id === "string" ? source.id : "";
  const techLevel = readTechLevel(source.techLevel, id || relativePath, problems);
  if (!id || !techLevel) return null;
  const cost = readCost(source.cost, id, problems);
  if (!cost) return null;
  const slots = readSlots(source.slots);
  return {
    id,
    name: typeof source.name === "string" ? source.name : id,
    description: typeof source.description === "string" ? source.description : "",
    category: typeof source.category === "string" ? source.category : "",
    kind,
    relativePath,
    slotType: typeof source.slotType === "string" ? source.slotType : null,
    image: typeof source.image === "string" ? source.image : "",
    techLevel,
    techByPRT: readTechByPrt(source.techByPRT),
    requiresPRT: stringList(source.requiresPRT),
    bannedPRT: stringList(source.bannedPRT),
    requiresLRT: stringList(source.requiresLRT),
    bannedLRT: stringList(source.bannedLRT),
    cost,
    mass: typeof source.mass === "number" ? source.mass : 0,
    stats: asRecord(source.stats) ?? {},
    acquisition: typeof source.acquisition === "string" ? source.acquisition : "research",
    mtOnly: source.mtOnly === true,
    origin: typeof source.origin === "string" ? source.origin : "",
    verified: source.verified !== false,
    needsReview: stringList(source.needsReview),
    techSource: typeof source.techSource === "string" ? source.techSource : null,
    allowedHulls: stringList(source.allowedHulls),
    bannedHulls: stringList(source.bannedHulls),
    minHullSizeRank: typeof source.minHullSizeRank === "number" ? source.minHullSizeRank : null,
    maxHullSizeRank: typeof source.maxHullSizeRank === "number" ? source.maxHullSizeRank : null,
    engineRole: source.engineRole === "travel" || source.engineRole === "maneuver" ? source.engineRole : null,
    constituents: stringList(source.constituents),
    combination: readCombination(source.combination),
    sizeClass: typeof source.sizeClass === "string" ? source.sizeClass : null,
    sizeRank: typeof source.sizeRank === "number" ? source.sizeRank : null,
    maneuverEngineSlot: source.maneuverEngineSlot === true,
    slots,
    layout: kind === "hull" ? readLayout(source.layout, id || relativePath, problems) : null,
    sortNumber: typeof source.sortNumber === "number" ? source.sortNumber : 0,
    document: source,
  };
}

function readTechLevel(value: unknown, id: string, problems: string[]): Record<Field, number> | null {
  const source = asRecord(value);
  if (!source) {
    problems.push(`${id}: techLevel must be an object`);
    return null;
  }
  const levels = emptyLevels();
  for (const field of FIELDS) {
    const level = source[field];
    if (typeof level !== "number") {
      problems.push(`${id}: techLevel.${field} must be a number`);
      return null;
    }
    levels[field] = level;
  }
  return levels;
}

function readTechByPrt(value: unknown): Record<string, Partial<Record<Field, number>>> {
  const source = asRecord(value);
  if (!source) return {};
  const overrides: Record<string, Partial<Record<Field, number>>> = {};
  for (const [prt, raw] of Object.entries(source)) {
    const fields = asRecord(raw);
    if (!fields) continue;
    const partial: Partial<Record<Field, number>> = {};
    for (const [field, level] of Object.entries(fields)) {
      if (isField(field) && typeof level === "number") partial[field] = level;
    }
    overrides[prt] = partial;
  }
  return overrides;
}

function readCost(value: unknown, id: string, problems: string[]): TechCost | null {
  const source = asRecord(value);
  if (!source) {
    problems.push(`${id}: cost must be an object`);
    return null;
  }
  const resources = source.resources;
  const ironium = source.ironium;
  const boranium = source.boranium;
  const germanium = source.germanium;
  if (
    typeof resources !== "number" ||
    typeof ironium !== "number" ||
    typeof boranium !== "number" ||
    typeof germanium !== "number"
  ) {
    problems.push(`${id}: cost fields must be numbers`);
    return null;
  }
  return { resources, ironium, boranium, germanium };
}

function readCombination(value: unknown): TechPart["combination"] {
  const source = asRecord(value);
  if (!source) return null;
  const costPremium = typeof source.costPremium === "number" ? source.costPremium : 1.25;
  const cloakCap = typeof source.cloakCap === "number" ? source.cloakCap : 0.9;
  const jammerCap = typeof source.jammerCap === "number" ? source.jammerCap : 0.95;
  return { costPremium, cloakCap, jammerCap };
}

function readSlots(value: unknown): { type: string; count: number; required: boolean }[] {
  if (!Array.isArray(value)) return [];
  const slots: { type: string; count: number; required: boolean }[] = [];
  for (const item of value) {
    const source = asRecord(item);
    if (!source || typeof source.type !== "string" || typeof source.count !== "number") continue;
    slots.push({ type: source.type, count: source.count, required: source.required === true });
  }
  return slots;
}

function readLayout(value: unknown, id: string, problems: string[]): HullLayout | null {
  if (value === undefined) return null;
  const source = asRecord(value);
  const positions = source && Array.isArray(source.slotPositions) ? source.slotPositions : null;
  const sourceName = source?.source === "craig-stars" || source?.source === "invented" || source?.source === "custom" ? source.source : null;
  if (!source || source.unit !== "cell" || !positions || !sourceName) {
    problems.push(`${id}: layout must set unit, slotPositions, and source`);
    return null;
  }
  const slotPositions: { x: number; y: number }[] = [];
  for (const point of positions) {
    const record = asRecord(point);
    if (!record || typeof record.x !== "number" || typeof record.y !== "number") {
      problems.push(`${id}: layout position must have x and y`);
      return null;
    }
    slotPositions.push({ x: record.x, y: record.y });
  }
  return {
    unit: "cell",
    slotPositions,
    cargo: readLayoutRect(source.cargo),
    spaceDock: readLayoutRect(source.spaceDock),
    source: sourceName,
  };
}

function readLayoutRect(value: unknown): { x: number; y: number; w: number; h: number; round: boolean } | null {
  const source = asRecord(value);
  if (!source) return null;
  if (typeof source.x !== "number" || typeof source.y !== "number" || typeof source.w !== "number" || typeof source.h !== "number") {
    return null;
  }
  return { x: source.x, y: source.y, w: source.w, h: source.h, round: source.round === true };
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function parseSlotTypes(document: unknown, problems: string[]): Record<string, readonly string[]> | null {
  const source = asRecord(document);
  const table = source ? asRecord(source.slotTypes) : null;
  if (!table) {
    problems.push("slot-types.json must contain slotTypes");
    return null;
  }
  const slotTypes: Record<string, readonly string[]> = {};
  for (const [name, accepts] of Object.entries(table)) {
    if (!Array.isArray(accepts) || accepts.some((item) => typeof item !== "string")) {
      problems.push(`slot type ${name} must list component slot types`);
      continue;
    }
    slotTypes[name] = accepts as string[];
  }
  return slotTypes;
}

function parseTraitMap(document: unknown, problems: string[]): Record<string, readonly string[]> | null {
  const source = asRecord(document);
  const traits = source ? asRecord(source.traits) : null;
  if (!traits) {
    problems.push("trait-map.json must contain traits");
    return null;
  }
  const traitMap: Record<string, readonly string[]> = {};
  for (const [name, codes] of Object.entries(traits)) {
    if (!Array.isArray(codes) || codes.some((item) => typeof item !== "string")) {
      problems.push(`trait map ${name} must list part-file codes`);
      continue;
    }
    traitMap[name] = codes as string[];
  }
  return traitMap;
}

function crossCheck(
  components: Map<string, TechPart>,
  hulls: Map<string, TechPart>,
  slotTypes: Record<string, readonly string[]>,
  config: ResearchConfig,
  rules: LibraryRules,
  problems: string[],
  warnings: string[],
): void {
  const soft = rules === "editor";
  const note = (message: string, warning: boolean) => {
    if (warning) warnings.push(message);
    else problems.push(message);
  };
  for (const part of components.values()) {
    for (const hullId of [...part.allowedHulls, ...part.bannedHulls]) {
      if (!hulls.has(hullId)) problems.push(`${part.id}: unknown hull id ${hullId}`);
    }
    for (const constituentId of part.constituents) {
      const constituent = components.get(constituentId);
      if (!constituent) {
        problems.push(`${part.id}: unknown constituent ${constituentId}`);
        continue;
      }
      for (const field of FIELDS) {
        if (part.techLevel[field] < constituent.techLevel[field]) {
          problems.push(
            `${part.id}: combined part needs ${field} ${part.techLevel[field]} < constituent ${constituentId} ${constituent.techLevel[field]}`,
          );
        }
      }
    }
    if (overlaps(part.requiresPRT, part.bannedPRT) || overlaps(part.requiresLRT, part.bannedLRT)) {
      problems.push(`${part.id}: trait both required and banned`);
    }
    checkEngine(part, problems);
    checkBookkeeping(part, problems, warnings);
    checkOverrides(part, config, problems, warnings);
    checkPrtPolicy(part, config, note, soft);
  }
  for (const hull of hulls.values()) {
    if (overlaps(hull.requiresPRT, hull.bannedPRT) || overlaps(hull.requiresLRT, hull.bannedLRT)) {
      problems.push(`${hull.id}: trait both required and banned`);
    }
    checkBookkeeping(hull, problems, warnings);
    checkOverrides(hull, config, problems, warnings);
    checkPrtPolicy(hull, config, note, soft);
    checkHullSlots(hull, slotTypes, problems);
  }
  checkUnlockDensity([...components.values(), ...hulls.values()], config.maxLevel, note, soft);
}

function overlaps(required: readonly string[], banned: readonly string[]): boolean {
  return required.some((code) => banned.includes(code));
}

function checkEngine(part: TechPart, problems: string[]): void {
  if (part.category === "Engine") {
    if (part.engineRole !== "travel" && part.engineRole !== "maneuver") {
      problems.push(`${part.id}: engine without engineRole`);
    }
    if (part.engineRole === "maneuver" && part.slotType !== "ManeuverEngine") {
      problems.push(`${part.id}: maneuver engine in wrong slot type`);
    }
    if (part.engineRole === "travel" && part.slotType !== "Engine") {
      problems.push(`${part.id}: travel engine in wrong slot type`);
    }
    if (part.stats.ramScoop === true && (part.minHullSizeRank ?? 0) < 3 && part.allowedHulls.length === 0) {
      problems.push(`${part.id}: ram scoop must set minHullSizeRank >= 3`);
    }
  } else if (part.engineRole) {
    problems.push(`${part.id}: engineRole on a non-engine`);
  }
}

function checkHullSlots(hull: TechPart, slotTypes: Record<string, readonly string[]>, problems: string[]): void {
  let maneuver = 0;
  for (const slot of hull.slots) {
    if (!slotTypes[slot.type]) problems.push(`${hull.id}: slot type ${slot.type} unknown`);
    if (slot.type === "ManeuverEngine") maneuver += slot.count;
  }
  if (hull.category !== "ShipHull") return;
  if (hull.sizeRank === null) problems.push(`${hull.id}: ship hull without sizeRank`);
  if (hull.sizeClass === "capital" && !hull.maneuverEngineSlot) {
    problems.push(`${hull.id}: capital-size hull must set maneuverEngineSlot=true`);
  }
  const wants = hull.maneuverEngineSlot || hull.sizeClass === "capital";
  if (wants) {
    if (maneuver !== 1) problems.push(`${hull.id}: hull with a battle engine slot needs exactly 1 ManeuverEngine slot`);
    if (!hull.slots.some((slot) => slot.type === "Engine")) {
      problems.push(`${hull.id}: hull with a battle engine slot lost its travel Engine slots`);
    }
  } else if (maneuver > 0) {
    problems.push(`${hull.id}: ManeuverEngine slot on a hull that is not a capital / battle-engine ship`);
  }
}

function checkBookkeeping(part: TechPart, problems: string[], warnings: string[]): void {
  if (part.origin !== "stars-derived" && part.origin !== "invented" && part.origin !== "custom") problems.push(`${part.id}: missing origin`);
  if (part.origin === "invented" && part.verified) problems.push(`${part.id}: invented items must be verified=false`);
  const raw = asRecord(part.document);
  if (raw && raw.mtOnly !== false && raw.mtOnly !== true) problems.push(`${part.id}: mtOnly must be a boolean (default false)`);
  if (part.mtOnly && part.acquisition !== "mysteryTrader") {
    warnings.push(`${part.id}: mtOnly=true on a non-Mystery-Trader part`);
  }
}

function checkOverrides(part: TechPart, config: ResearchConfig, problems: string[], warnings: string[]): void {
  for (const [prt, override] of Object.entries(part.techByPRT)) {
    if (!config.prts.includes(prt)) problems.push(`${part.id}: techByPRT key ${prt} is not a game PRT`);
    for (const [field, level] of Object.entries(override)) {
      if (!isField(field)) {
        problems.push(`${part.id}: techByPRT[${prt}] unknown field ${field}`);
        continue;
      }
      if (part.techLevel[field] === 0) {
        problems.push(`${part.id}: techByPRT[${prt}].${field} overrides a field with no default requirement`);
      } else if (level === part.techLevel[field]) {
        warnings.push(`${part.id}: techByPRT[${prt}].${field} equals the default (redundant)`);
      } else if (level === undefined || level < 0 || level > config.maxLevel) {
        problems.push(`${part.id}: techByPRT[${prt}].${field} out of range`);
      }
    }
  }
  for (const code of [...part.requiresPRT, ...part.bannedPRT]) {
    if (!config.prts.includes(code)) problems.push(`${part.id}: unknown PRT code ${code}`);
  }
}

function checkPrtPolicy(
  part: TechPart,
  config: ResearchConfig,
  note: (message: string, warning: boolean) => void,
  soft: boolean,
): void {
  if (!config.policy.prtGatesOnlyOnEngines) return;
  if (part.requiresPRT.length === 0 && part.bannedPRT.length === 0) return;
  if (part.category === "Engine") return;
  const listed = part.requiresPRT.join(",") || part.bannedPRT.join(",");
  note(`${part.id}: PRT gate on a non-engine (${listed}); policy allows PRT gates on engines only`, soft);
}

function checkUnlockDensity(
  parts: TechPart[],
  maxLevel: number,
  note: (message: string, warning: boolean) => void,
  soft: boolean,
): void {
  for (const field of FIELDS) {
    const counts = new Map<number, number>();
    for (const part of parts) {
      const level = part.techLevel[field];
      if (level > 0) counts.set(level, (counts.get(level) ?? 0) + 1);
    }
    // The per-level unlock cap is off for now. A field may have more than 3 parts at one level.
    // for (const [level, count] of counts) {
    //   if (count > 3) note(`${field} level ${level}: ${count} unlocks (max 3)`, soft);
    // }
    const levels = [...counts.keys()].sort((a, b) => a - b);
    const top = levels.length === 0 ? 0 : (levels[levels.length - 1] ?? 0);
    const late = levels.filter((level) => level >= 30 && level <= maxLevel);
    if (top < 40) note(`${field}: highest unlock is level ${top} (need >= 40)`, soft);
    if (late.length < 6) note(`${field}: only ${late.length} distinct unlock levels in 30-42 (need >= 6)`, soft);
    if (!late.some((level) => level >= 40)) note(`${field}: nothing unlocks at 40+`, soft);
  }
}

function finishRegistry(
  components: Map<string, TechPart>,
  hulls: Map<string, TechPart>,
  slotTypes: Record<string, readonly string[]>,
  costs: CostTable,
  config: ResearchConfig,
  traitMap: Record<string, readonly string[]>,
  designConfig: DesignConfig | null,
): TechRegistry {
  const parts = new Map<string, TechPart>([...components, ...hulls]);
  const byCategory = new Map<string, TechPart[]>();
  for (const part of parts.values()) {
    const list = byCategory.get(part.category) ?? [];
    list.push(part);
    list.sort((a, b) => a.sortNumber - b.sortNumber || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    byCategory.set(part.category, list);
  }
  const byFieldLevel = emptyFieldMaps();
  for (const part of parts.values()) {
    for (const field of FIELDS) {
      const level = part.techLevel[field];
      if (level <= 0) continue;
      const bucket = byFieldLevel[field];
      const ids = bucket.get(level) ?? [];
      ids.push(part.id);
      bucket.set(level, ids);
    }
  }
  return {
    components,
    hulls,
    parts,
    byCategory,
    byFieldLevel,
    slotTypes,
    costs,
    config,
    traitMap,
    designConfig,
    componentCount: components.size,
    hullCount: hulls.size,
  };
}

function emptyFieldMaps(): Record<Field, Map<number, string[]>> {
  return {
    energy: new Map(),
    weapons: new Map(),
    propulsion: new Map(),
    construction: new Map(),
    electronics: new Map(),
    biotechnology: new Map(),
    miniaturization: new Map(),
    planetary: new Map(),
  };
}

export function clearSchemaCache(): void {
  validatorCache.clear();
}
