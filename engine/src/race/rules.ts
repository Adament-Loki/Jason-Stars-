import {
  AR_RES_MAX,
  AR_RES_MIN,
  ECONOMY,
  FORBIDDEN_LRTS,
  HANDICAP_CAP,
  LRT_PRICE,
  RACE_NAME_MAX_LENGTH,
  TECH_FIELDS,
  TECH_MAX,
  TECH_MIN,
  TECH_RANGE,
  type HandicapUse,
} from "./data.js";
import { balance, effectiveBaseline } from "./points.js";
import type { Race } from "./race.js";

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

  const baseline = effectiveBaseline(race);
  for (let field = 0; field < TECH_FIELDS.length; field += 1) {
    const level = race.tech[field];
    const base = baseline[field] ?? 0;
    const min = Math.max(TECH_MIN, base - TECH_RANGE);
    const max = Math.min(TECH_MAX, base + TECH_RANGE);
    if (level === undefined || !Number.isInteger(level) || level < min || level > max) {
      const name = TECH_FIELDS[field];
      errors.push(`${name} tech must stay within 3 levels of ${base} (0-6)`);
    }
  }
  for (let field = 0; field < TECH_FIELDS.length; field += 1) {
    const rate = race.rates[field];
    if (rate === undefined || !Number.isInteger(rate) || rate < 0 || rate > 2) {
      errors.push(`${TECH_FIELDS[field]} rate out of 0..2`);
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
