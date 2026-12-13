import {
  AR_RES_MAX,
  AR_RES_MIN,
  ECONOMY,
  FORBIDDEN_LRTS,
  HANDICAP_CAP,
  LRT_PRICE,
  RACE_NAME_MAX_LENGTH,
  RESEARCH_FIELDS,
  TECH_MAX,
  TECH_MIN,
  type HandicapUse,
  type PrtId,
} from "./data.js";
import { balance } from "./points.js";
import { racePortraitIndex, raceSigilIndex, researchFieldLevel, researchFieldRate, type Race } from "./race.js";

export type Handicap = { points: number; use: HandicapUse; result: string };

const AR_BLOCKED: ReadonlySet<HandicapUse> = new Set(["Mines", "Factories", "Defenses"]);

export function handicapResult(use: HandicapUse, points: number): string {
  if (use === "SurfaceMinerals") return `${points * 10} kT surface minerals`;
  if (use === "MineralConcentrations") {
    const lowest = Math.max(Math.floor(points / 2), points ? 1 : 0);
    return `+${lowest} on the lowest concentration, +${Math.floor((lowest + 1) / 2)} on all`;
  }
  if (use === "Mines") return `${Math.floor(points / 2)} mines`;
  if (use === "Factories") return `${Math.floor(points / 5)} factories`;
  if (use === "Defenses") return `${Math.floor((points + 5) / 10)} defenses`;
  return "";
}

export type RacePublicSummary = {
  name: string;
  plural: string;
  prt: PrtId;
  portrait: number;
  sigil: number;
  handicapPoints: number;
};

/**
 * Public facts for a later screen. handicapPoints is the leftover advantage,
 * max(0, balance), and is not capped at the amount that can be spent.
 */
export function racePublicSummary(race: Race): RacePublicSummary {
  return {
    name: race.name,
    plural: race.plural,
    prt: race.prt,
    portrait: racePortraitIndex(race.portrait),
    sigil: raceSigilIndex(race.sigil, race.portrait),
    handicapPoints: Math.max(0, balance(race)),
  };
}

export function handicap(race: Race, knownBalance?: number): Handicap {
  const bal = knownBalance === undefined ? balance(race) : knownBalance;
  const points = Math.max(0, Math.min(HANDICAP_CAP, bal));
  let use = race.handicap_use;
  if (race.prt === "AR" && AR_BLOCKED.has(use)) use = "SurfaceMinerals";
  return { points, use, result: handicapResult(use, points) };
}

function inRange(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}

/** Every field may start at any integer from 0 through 6. The race is unused; the window no longer follows the baseline. */
export function startLevelRange(race: Race, fieldIndex: number): { min: number; max: number } {
  void race;
  void fieldIndex;
  return { min: TECH_MIN, max: TECH_MAX };
}

/** Exact strings from the validation table, plus range checks for economy and rates. */
export function validate(race: Race, knownBalance?: number): string[] {
  const errors: string[] = [];
  if (race.name.length > RACE_NAME_MAX_LENGTH) errors.push(`name longer than ${RACE_NAME_MAX_LENGTH}`);
  if (race.plural.length > RACE_NAME_MAX_LENGTH) errors.push(`plural longer than ${RACE_NAME_MAX_LENGTH}`);
  for (let axis = 0; axis < 3; axis += 1) {
    if (race.imm[axis]) continue;
    const lo = race.lo[axis];
    const hi = race.hi[axis];
    if (lo === undefined || hi === undefined || !Number.isInteger(lo) || !Number.isInteger(hi) || lo < 0 || hi > 200) {
      errors.push(`axis ${axis} out of 0..200`);
      continue;
    }
    if (!(lo < hi) || hi - lo < 40) errors.push(`axis ${axis} narrower than 40`);
  }
  if (!Number.isInteger(race.growth) || race.growth < 1 || race.growth > 20) errors.push("growth 1..20");

  for (let field = 0; field < RESEARCH_FIELDS.length; field += 1) {
    const level = researchFieldLevel(race, field);
    const range = startLevelRange(race, field);
    if (!Number.isInteger(level) || level < range.min || level > range.max) {
      const name = RESEARCH_FIELDS[field];
      errors.push(`${name} tech must be 0-6`);
    }
  }
  for (let field = 0; field < RESEARCH_FIELDS.length; field += 1) {
    const rate = researchFieldRate(race, field);
    if (!Number.isInteger(rate) || rate < 0 || rate > 2) {
      errors.push(`${RESEARCH_FIELDS[field]} rate out of 0..2`);
    }
  }

  const seen = new Set<string>();
  let lrtBad = false;
  for (const name of race.lrts) {
    if (LRT_PRICE[name] === undefined || seen.has(name)) lrtBad = true;
    seen.add(name);
  }
  if (lrtBad) errors.push("unknown or duplicate LRT");

  const forbidden = FORBIDDEN_LRTS[race.prt] ?? [];
  const taken = forbidden.filter((name) => race.lrts.includes(name));
  if (taken.length > 0) errors.push(`${race.prt} cannot take ${taken.join(", ")}`);

  if (race.prt === "AR") {
    if (!inRange(race.ar_res, AR_RES_MIN, AR_RES_MAX)) errors.push("AltRealityResources out of range");
  } else {
    for (const spec of ECONOMY) {
      if (!inRange(race[spec.key], spec.min, spec.max)) {
        errors.push(`${spec.label} out of ${spec.min}..${spec.max}`);
      }
    }
    if (typeof race.ge !== "boolean") errors.push("Factories cost less germanium out of range");
  }

  const bal = knownBalance === undefined ? balance(race) : knownBalance;
  if (bal < 0) errors.push("balance below 0");
  return errors;
}
