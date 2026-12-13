import {
  AR_RES_DEFAULT,
  ECONOMY,
  HANDICAP_USES,
  PRTS_BY_ID,
  type Axis3,
  type HandicapUse,
  type Imm3,
  type PrtId,
  type Tech6,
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
  exp_tech3: boolean;
  handicap_use: HandicapUse;
};

function tech6(value: Tech6): Tech6 {
  return [value[0], value[1], value[2], value[3], value[4], value[5]];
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

export function defaultRace(prt: PrtId = "JoAT"): Race {
  const def = PRTS_BY_ID[prt];
  return {
    name: "New race",
    plural: "New races",
    icon: 0,
    portrait: 0,
    sigil: null,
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
    rates: readTech(source, "rates"),
    tech: readTech(source, "tech"),
    exp_tech3: readBoolean(source, "exp_tech3"),
    handicap_use: handicap,
  };
  for (const field of ECONOMY) {
    if (!Object.hasOwn(race, field.key)) throw new RaceJsonError(`${field.key} is missing`);
  }
  return race;
}
