import {
  AR_RES_DEFAULT,
  ECONOMY,
  HANDICAP_USES,
  PRTS_BY_ID,
  RATE_NORMAL,
  RESEARCH_FIELDS,
  type Axis3,
  type HandicapUse,
  type Imm3,
  type PrtId,
  type ResearchFieldName,
  type Tech6,
  type Tech8,
  isHandicapUse,
  isPrt,
} from "./data.js";

export type Race = {
  name: string;
  plural: string;
  icon: number;
  /** 0..24. The file's icon is written equal to this. */
  portrait: number;
  /** Null follows the portrait. A number is an override and stays when the portrait changes. */
  sigil: number | null;
  prt: PrtId;
  lrts: string[];
  lo: Axis3;
  hi: Axis3;
  imm: Imm3;
  growth: number;
  col: number;
  fout: number;
  fcost: number;
  fop: number;
  ge: boolean;
  mout: number;
  mcost: number;
  mop: number;
  ar_res: number;
  rates: Tech6;
  tech: Tech6;
  /** All eight research rates, keyed by field name. Absent on an old in-memory race. */
  rates8?: Tech8;
  /** All eight starting levels, keyed by field name. Absent on an old in-memory race. */
  tech8?: Tech8;
  exp_tech3: boolean;
  handicap_use: HandicapUse;
};

export type RaceJson = {
  name: string;
  plural: string;
  icon: number;
  portrait: number;
  sigil: number | null;
  prt: PrtId;
  lrts: string[];
  lo: Axis3;
  hi: Axis3;
  imm: Imm3;
  growth: number;
  col: number;
  fout: number;
  fcost: number;
  fop: number;
  ge: boolean;
  mout: number;
  mcost: number;
  mop: number;
  ar_res: number;
  rates: Tech6;
  tech: Tech6;
  rates8: Tech8;
  tech8: Tech8;
  exp_tech3: boolean;
  handicap_use: HandicapUse;
};

function tech6(value: Tech6): Tech6 {
  return [value[0], value[1], value[2], value[3], value[4], value[5]];
}

const EXTRA_FIELDS = ["Miniaturization", "Planetary/Orbital"] as const satisfies readonly ResearchFieldName[];

function blankTech8(rates: Tech6, tech: Tech6): { rates8: Tech8; tech8: Tech8 } {
  const rates8 = {} as Tech8;
  const tech8 = {} as Tech8;
  for (let index = 0; index < RESEARCH_FIELDS.length; index += 1) {
    const name = RESEARCH_FIELDS[index];
    if (!name) continue;
    if (index < 6) {
      rates8[name] = rates[index] ?? RATE_NORMAL;
      tech8[name] = tech[index] ?? 0;
    } else {
      rates8[name] = RATE_NORMAL;
      tech8[name] = 0;
    }
  }
  return { rates8, tech8 };
}

function copyTech8(value: Tech8): Tech8 {
  const next = {} as Tech8;
  for (const name of RESEARCH_FIELDS) next[name] = value[name];
  return next;
}

/**
 * Eight rates and levels. The first six follow the arrays so an edit of
 * `rates` or `tech` still scores. The two new fields follow the maps,
 * or Normal and 0 when a race has no maps.
 */
export function researchMaps(race: Race): { rates8: Tech8; tech8: Tech8 } {
  const next = blankTech8(race.rates, race.tech);
  for (const name of EXTRA_FIELDS) {
    const rate = race.rates8?.[name];
    const level = race.tech8?.[name];
    if (typeof rate === "number") next.rates8[name] = rate;
    if (typeof level === "number") next.tech8[name] = level;
  }
  return next;
}

function storedMaps(race: Race): { rates8: Tech8; tech8: Tech8 } {
  const maps = researchMaps(race);
  return { rates8: copyTech8(maps.rates8), tech8: copyTech8(maps.tech8) };
}

export function researchFieldLevel(race: Race, index: number): number {
  const name = RESEARCH_FIELDS[index];
  if (!name) return 0;
  if (index < 6) return race.tech[index] ?? 0;
  const level = race.tech8?.[name];
  return typeof level === "number" ? level : 0;
}

export function researchFieldRate(race: Race, index: number): number {
  const name = RESEARCH_FIELDS[index];
  if (!name) return RATE_NORMAL;
  if (index < 6) return race.rates[index] ?? RATE_NORMAL;
  const rate = race.rates8?.[name];
  return typeof rate === "number" ? rate : RATE_NORMAL;
}

export function withResearchLevel(race: Race, index: number, level: number): Race {
  const name = RESEARCH_FIELDS[index];
  if (!name) return race;
  const maps = researchMaps(race);
  maps.tech8[name] = level;
  if (index < 6) {
    const tech = tech6(race.tech);
    tech[index] = level;
    return { ...race, tech, rates8: maps.rates8, tech8: maps.tech8 };
  }
  return { ...race, rates8: maps.rates8, tech8: maps.tech8 };
}

export function withResearchRate(race: Race, index: number, rate: number): Race {
  const name = RESEARCH_FIELDS[index];
  if (!name) return race;
  const maps = researchMaps(race);
  maps.rates8[name] = rate;
  if (index < 6) {
    const rates = tech6(race.rates);
    rates[index] = rate;
    return { ...race, rates, rates8: maps.rates8, tech8: maps.tech8 };
  }
  return { ...race, rates8: maps.rates8, tech8: maps.tech8 };
}

/** Portraits and paired sigils shipped in race-icons, race-01 through race-25. */
export const RACE_ICON_COUNT = 25;

/** Original symbols generic-01 through generic-20. Sigils only, never portraits. */
export const GENERIC_SIGIL_COUNT = 20;

/** Paired sigils plus the generic set. Valid sigil indices are 0..44. */
export const SIGIL_COUNT = RACE_ICON_COUNT + GENERIC_SIGIL_COUNT;

/**
 * `race.icon` to `"race-01"`..`"race-25"`.
 * Out-of-range or non-integer values fall back to the first portrait.
 */
export function raceIconId(icon: number): string {
  const index = Number.isInteger(icon) && icon >= 0 && icon < RACE_ICON_COUNT ? icon : 0;
  return `race-${String(index + 1).padStart(2, "0")}`;
}

/** Portrait index 0..24. Out of range falls back to 0, same as raceIconId. */
export function racePortraitIndex(portrait: number): number {
  return Number.isInteger(portrait) && portrait >= 0 && portrait < RACE_ICON_COUNT ? portrait : 0;
}

/**
 * Null uses the portrait. A number in 0..44 uses that sigil.
 * Out of range falls back to the portrait's pair.
 */
export function raceSigilIndex(sigil: number | null, portrait: number): number {
  if (sigil === null) return racePortraitIndex(portrait);
  if (Number.isInteger(sigil) && sigil >= 0 && sigil < SIGIL_COUNT) return sigil;
  return racePortraitIndex(portrait);
}

/**
 * 0..24 is race-01..race-25. 25..44 is generic-01..generic-20.
 * An index passed here has no portrait, so an out-of-range value falls back to race-01.
 * Callers that know the portrait resolve with raceSigilIndex first.
 */
export function sigilId(index: number): string {
  const safe = Number.isInteger(index) && index >= 0 && index < SIGIL_COUNT ? index : 0;
  if (safe < RACE_ICON_COUNT) return raceIconId(safe);
  return `generic-${String(safe - RACE_ICON_COUNT + 1).padStart(2, "0")}`;
}

/** Built-in PRT looks. Custom races keep whatever portrait and sigil the player picks. */
const DEFAULT_PRT_LOOK: Record<PrtId, { portrait: number; sigil: number | null }> = {
  JoAT: { portrait: 0, sigil: null },
  HE: { portrait: 4, sigil: 4 },
  AR: { portrait: 9, sigil: 9 },
  IL: { portrait: 14, sigil: 14 },
  WM: { portrait: 20, sigil: 20 },
};

export function defaultRace(prt: PrtId = "JoAT"): Race {
  const def = PRTS_BY_ID[prt];
  const look = DEFAULT_PRT_LOOK[prt];
  return {
    name: "New race",
    plural: "New races",
    icon: look.portrait,
    portrait: look.portrait,
    sigil: look.sigil,
    prt,
    lrts: [...def.baked],
    lo: [40, 40, 40],
    hi: [160, 160, 160],
    imm: [false, false, false],
    growth: 15,
    col: 10,
    fout: 10,
    fcost: 10,
    fop: 10,
    ge: false,
    mout: 10,
    mcost: 5,
    mop: 10,
    ar_res: AR_RES_DEFAULT,
    rates: [1, 1, 1, 1, 1, 1],
    tech: tech6(def.baseline),
    ...blankTech8([1, 1, 1, 1, 1, 1], tech6(def.baseline)),
    exp_tech3: false,
    handicap_use: "SurfaceMinerals",
  };
}

export function cloneRace(race: Race): Race {
  return {
    ...race,
    lrts: [...race.lrts],
    lo: [race.lo[0], race.lo[1], race.lo[2]],
    hi: [race.hi[0], race.hi[1], race.hi[2]],
    imm: [race.imm[0], race.imm[1], race.imm[2]],
    rates: tech6(race.rates),
    tech: tech6(race.tech),
    ...storedMaps(race),
  };
}

/** JSON field names from the race data model. A stored balance is never read. */
export function raceToJson(race: Race): RaceJson {
  return {
    name: race.name,
    plural: race.plural,
    icon: race.portrait,
    portrait: race.portrait,
    sigil: race.sigil,
    prt: race.prt,
    lrts: [...race.lrts],
    lo: [race.lo[0], race.lo[1], race.lo[2]],
    hi: [race.hi[0], race.hi[1], race.hi[2]],
    imm: [race.imm[0], race.imm[1], race.imm[2]],
    growth: race.growth,
    col: race.col,
    fout: race.fout,
    fcost: race.fcost,
    fop: race.fop,
    ge: race.ge,
    mout: race.mout,
    mcost: race.mcost,
    mop: race.mop,
    ar_res: race.ar_res,
    rates: tech6(race.rates),
    tech: tech6(race.tech),
    ...storedMaps(race),
    exp_tech3: race.exp_tech3,
    handicap_use: race.handicap_use,
  };
}

export class RaceJsonError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RaceJsonError";
  }
}

function readObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new RaceJsonError("race JSON must be an object");
  }
  return value as Record<string, unknown>;
}

function readString(source: Record<string, unknown>, key: string, fallback?: string): string {
  const value = source[key];
  if (typeof value === "string") return value;
  if (value === undefined && fallback !== undefined) return fallback;
  throw new RaceJsonError(`${key} must be text`);
}

function readNumber(source: Record<string, unknown>, key: string, fallback?: number): number {
  const value = source[key];
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (value === undefined && fallback !== undefined) return fallback;
  throw new RaceJsonError(`${key} must be a number`);
}

function readBoolean(source: Record<string, unknown>, key: string, fallback?: boolean): boolean {
  const value = source[key];
  if (typeof value === "boolean") return value;
  if (value === undefined && fallback !== undefined) return fallback;
  throw new RaceJsonError(`${key} must be a boolean`);
}

function readAxis(source: Record<string, unknown>, key: string): Axis3 {
  const value = source[key];
  if (!Array.isArray(value) || value.length !== 3 || value.some((item) => typeof item !== "number")) {
    throw new RaceJsonError(`${key} must be three numbers`);
  }
  const [a, b, c] = value as number[];
  if (a === undefined || b === undefined || c === undefined) throw new RaceJsonError(`${key} must be three numbers`);
  return [a, b, c];
}

function readImm(source: Record<string, unknown>): Imm3 {
  const value = source.imm;
  if (!Array.isArray(value) || value.length !== 3 || value.some((item) => typeof item !== "boolean")) {
    throw new RaceJsonError("imm must be three booleans");
  }
  const [a, b, c] = value as boolean[];
  if (a === undefined || b === undefined || c === undefined) throw new RaceJsonError("imm must be three booleans");
  return [a, b, c];
}

function readTech(source: Record<string, unknown>, key: string): Tech6 {
  const value = source[key];
  if (!Array.isArray(value) || value.length !== 6 || value.some((item) => typeof item !== "number")) {
    throw new RaceJsonError(`${key} must be six numbers`);
  }
  const nums = value as number[];
  return [nums[0] ?? 0, nums[1] ?? 0, nums[2] ?? 0, nums[3] ?? 0, nums[4] ?? 0, nums[5] ?? 0];
}

/** Known field names only. Unknown keys are ignored. A missing object means the caller keeps the arrays. */
function readFieldMap(source: Record<string, unknown>, key: string): Record<string, number> | null {
  if (!Object.hasOwn(source, key)) return null;
  const value = source[key];
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const out: Record<string, number> = {};
  for (const [name, item] of Object.entries(value)) {
    if (typeof item === "number" && Number.isFinite(item)) out[name] = item;
  }
  return out;
}

/**
 * rates8 and tech8 win for every field they name.
 * Without them, the six arrays stand and Miniaturization and Planetary/Orbital are Normal at 0.
 */
function readResearch(source: Record<string, unknown>): { rates: Tech6; tech: Tech6; rates8: Tech8; tech8: Tech8 } {
  const rates = readTech(source, "rates");
  const tech = readTech(source, "tech");
  const maps = blankTech8(rates, tech);
  const rawRates = readFieldMap(source, "rates8");
  const rawTech = readFieldMap(source, "tech8");
  if (rawRates) {
    for (const name of RESEARCH_FIELDS) {
      const value = rawRates[name];
      if (typeof value === "number") maps.rates8[name] = value;
    }
  }
  if (rawTech) {
    for (const name of RESEARCH_FIELDS) {
      const value = rawTech[name];
      if (typeof value === "number") maps.tech8[name] = value;
    }
  }
  return {
    rates: [
      maps.rates8.Energy,
      maps.rates8.Weapons,
      maps.rates8.Propulsion,
      maps.rates8.Construction,
      maps.rates8.Electronics,
      maps.rates8.Biotechnology,
    ],
    tech: [
      maps.tech8.Energy,
      maps.tech8.Weapons,
      maps.tech8.Propulsion,
      maps.tech8.Construction,
      maps.tech8.Electronics,
      maps.tech8.Biotechnology,
    ],
    rates8: maps.rates8,
    tech8: maps.tech8,
  };
}

function readSigil(source: Record<string, unknown>): number | null {
  if (!Object.hasOwn(source, "sigil") || source.sigil === null) return null;
  return readNumber(source, "sigil");
}

function readLrts(source: Record<string, unknown>): string[] {
  const value = source.lrts;
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new RaceJsonError("lrts must be a list of ids");
  }
  return [...(value as string[])];
}

/**
 * Load a race. Missing plural and icon use the defaults.
 * portrait defaults to icon, then 0. A missing sigil stays null so it follows the portrait.
 * rates8 and tech8, when present, set every field they name. Otherwise the six arrays stand
 * and Miniaturization and Planetary/Orbital are Normal at level 0.
 * Names are kept as stored, including ones longer than the limit. Any stored balance is ignored.
 */
export function raceFromJson(value: unknown): Race {
  const source = readObject(value);
  const prt = source.prt;
  if (!isPrt(prt)) throw new RaceJsonError("prt must be HE, AR, JoAT, IL, or WM");
  const handicap = source.handicap_use;
  if (!isHandicapUse(handicap)) {
    throw new RaceJsonError(`handicap_use must be one of ${HANDICAP_USES.join(", ")}`);
  }
  const icon = readNumber(source, "icon", 0);
  const research = readResearch(source);
  const race: Race = {
    name: readString(source, "name"),
    plural: readString(source, "plural", "New races"),
    icon,
    portrait: Object.hasOwn(source, "portrait") ? readNumber(source, "portrait") : icon,
    sigil: readSigil(source),
    prt,
    lrts: readLrts(source),
    lo: readAxis(source, "lo"),
    hi: readAxis(source, "hi"),
    imm: readImm(source),
    growth: readNumber(source, "growth"),
    col: readNumber(source, "col"),
    fout: readNumber(source, "fout"),
    fcost: readNumber(source, "fcost"),
    fop: readNumber(source, "fop"),
    ge: readBoolean(source, "ge"),
    mout: readNumber(source, "mout"),
    mcost: readNumber(source, "mcost"),
    mop: readNumber(source, "mop"),
    ar_res: readNumber(source, "ar_res"),
    rates: research.rates,
    tech: research.tech,
    rates8: research.rates8,
    tech8: research.tech8,
    exp_tech3: readBoolean(source, "exp_tech3"),
    handicap_use: handicap,
  };
  for (const field of ECONOMY) {
    if (!Object.hasOwn(race, field.key)) throw new RaceJsonError(`${field.key} is missing`);
  }
  return race;
}
