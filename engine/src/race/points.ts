import {
  AR_RES_DEFAULT,
  AR_RES_PER,
  ECONOMY,
  GE_COST,
  GLOBAL_TECH_DEFAULT,
  GROWTH,
  H_DEFAULT,
  HE_HAB_IMMUNE,
  HE_HAB_REF,
  HE_HAB_WIDE,
  LRT_PRICE,
  MIN_WIDTH,
  PRTS_BY_ID,
  RATE_ESC_BASE,
  REF_COST,
  REF_GPRIME,
  TECH3_FACTOR,
  TECH_BASE,
  type EconKey,
  type PrtId,
  type Tech6,
  type Tech8,
} from "./data.js";
import { habitability } from "./hab.js";
import { floorDiv, roundHalfAway, truncDiv } from "./int.js";
import type { Race } from "./race.js";

export type Term = { label: string; points: number };

/** Growth outside 1..20 is clamped. g' and the refund come from the growth table. */
export function gPrime(growth: number): { gp: number; refund: number } {
  const index = Math.min(20, Math.max(1, Math.trunc(growth))) - 1;
  const row = GROWTH[index];
  if (!row) return { gp: 27, refund: 0 };
  return { gp: row.gp, refund: row.refund };
}

export function techCurve(steps: number): number {
  if (steps === 0) return 0;
  const magnitude = Math.abs(steps);
  const raw = TECH_BASE * (2 ** magnitude - 1);
  return steps > 0 ? raw : -raw;
}

export function tri(count: number): number {
  return floorDiv(RATE_ESC_BASE * count * (count + 1), 2);
}

/** + cost, - refund. Price 0 is ignored. Order does not matter. */
export function escalatedLrt(names: readonly string[]): number {
  const positive: number[] = [];
  const negative: number[] = [];
  for (const name of names) {
    const price = LRT_PRICE[name];
    if (price === undefined || price === 0) continue;
    if (price > 0) positive.push(price);
    else negative.push(-price);
  }
  positive.sort((a, b) => b - a);
  negative.sort((a, b) => b - a);
  let cost4 = 0;
  for (let k = 0; k < positive.length; k += 1) cost4 += (positive[k] ?? 0) * (4 + k);
  let refund4 = 0;
  for (let k = 0; k < negative.length; k += 1) refund4 += (negative[k] ?? 0) * Math.max(1, 4 - k);
  return floorDiv(cost4, 4) - floorDiv(refund4, 4);
}

export function effectiveBaseline(race: Race): Tech6 {
  const baseline = PRTS_BY_ID[race.prt].baseline;
  const next: Tech6 = [
    baseline[0],
    baseline[1],
    baseline[2],
    baseline[3],
    baseline[4],
    baseline[5],
  ];
  if (!race.exp_tech3) return next;
  const floor = race.prt === "JoAT" ? 4 : 3;
  for (let i = 0; i < 6; i += 1) {
    if (race.rates[i] !== 2) continue;
    const current = next[i];
    if (current === undefined) continue;
    next[i] = Math.max(current, floor);
  }
  return next;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** Mean of the three per-axis Hyper Expansion habitat factors. */
export function heHabMult(race: Race): number {
  let sum = 0;
  for (let axis = 0; axis < 3; axis += 1) {
    if (race.imm[axis]) {
      sum += HE_HAB_IMMUNE;
      continue;
    }
    const lo = race.lo[axis] ?? 0;
    const hi = race.hi[axis] ?? 0;
    const span = clamp01((hi - lo - MIN_WIDTH) / (200 - MIN_WIDTH));
    sum += 1 + span * (HE_HAB_WIDE - 1);
  }
  return sum / 3;
}

export function habGrowthTerm(race: Race, score: number = habitability(race)): number {
  const chosen = gPrime(race.growth);
  let price = floorDiv(REF_COST * score * chosen.gp, H_DEFAULT * REF_GPRIME);
  let refund = chosen.refund;
  if (race.prt === "HE") {
    refund = gPrime(Math.min(20, 2 * race.growth)).refund;
    price = roundHalfAway(price * (heHabMult(race) / HE_HAB_REF));
  }
  return truncDiv(REF_COST - price + refund, 3);
}

/**
 * Rising step cost. Step n from the default is n times `per`.
 * A worse setting refunds; a better setting costs.
 */
export function steppedPoints(per: number, delta: number): number {
  if (delta === 0 || per === 0) return 0;
  const steps = Math.abs(delta);
  const magnitude = floorDiv(Math.abs(per) * steps * (steps + 1), 2);
  return Math.sign(per) * Math.sign(delta) * magnitude;
}

export function economyPoints(race: Race, key: EconKey): number {
  const spec = ECONOMY.find((row) => row.key === key);
  if (!spec) return 0;
  return steppedPoints(spec.per, race[key] - spec.def);
}

export function economyTerms(race: Race): Term[] {
  const terms: Term[] = ECONOMY.map((row) => ({
    label: row.label,
    points: steppedPoints(row.per, race[row.key] - row.def),
  }));
  terms.push({ label: "Factories cost less germanium", points: race.ge ? steppedPoints(GE_COST, 1) : 0 });
  return terms;
}

let everyPlanetScore: number | undefined;

function everyPlanet(): number {
  if (everyPlanetScore === undefined) {
    everyPlanetScore = habitability({
      lo: [40, 40, 40],
      hi: [160, 160, 160],
      imm: [true, true, true],
    });
  }
  return everyPlanetScore;
}

/** Whole-number "1 in X" from H against the all-planet score. */
export function habitableIn(score: number): number {
  if (score <= 0) return 0;
  return roundHalfAway(everyPlanet() / score);
}

export function packageValue(prt: PrtId): number {
  const def = PRTS_BY_ID[prt];
  let tech = 0;
  for (const level of def.baseline) tech += techCurve(level - GLOBAL_TECH_DEFAULT);
  return escalatedLrt(def.baked) + tech;
}

/** Points charged to raise Expensive fields to the tech-3 (JoAT: tech-4) floor. */
export function expensiveBaselineRaise(race: Race): number {
  const imagined: Race = { ...race, exp_tech3: true };
  const baseline = effectiveBaseline(imagined);
  const prtBaseline = PRTS_BY_ID[race.prt].baseline;
  let raise = 0;
  for (let i = 0; i < 6; i += 1) {
    raise += Math.trunc(TECH3_FACTOR * techCurve((baseline[i] ?? 0) - (prtBaseline[i] ?? 0)));
  }
  return raise;
}

const EXTRA_RESEARCH = ["Miniaturization", "Planetary/Orbital"] as const;

function extraNumber(map: Tech8 | undefined, name: (typeof EXTRA_RESEARCH)[number], fallback: number): number {
  const value = map?.[name];
  return typeof value === "number" ? value : fallback;
}

export function terms(race: Race, knownScore?: number): Term[] {
  const rows: Term[] = [{ label: `Starting pool (${race.prt})`, points: PRTS_BY_ID[race.prt].pool }];
  rows.push({
    label: "Habitat and growth vs default",
    points: knownScore === undefined ? habGrowthTerm(race) : habGrowthTerm(race, knownScore),
  });
  if (race.prt === "AR") {
    rows.push({
      label: "AltRealityResources",
      points: steppedPoints(AR_RES_PER, race.ar_res - AR_RES_DEFAULT),
    });
  } else {
    rows.push(...economyTerms(race));
  }
  let cheap = race.rates.filter((rate) => rate === 0).length;
  let expensive = race.rates.filter((rate) => rate === 2).length;
  for (const name of EXTRA_RESEARCH) {
    const rate = extraNumber(race.rates8, name, 1);
    if (rate === 0) cheap += 1;
    if (rate === 2) expensive += 1;
  }
  rows.push({ label: "Research rates", points: tri(expensive) - tri(cheap) });
  const baseline = effectiveBaseline(race);
  if (race.exp_tech3) {
    rows.push({ label: "Expensive fields start at tech 3", points: -expensiveBaselineRaise(race) });
  }
  let tech = 0;
  for (let i = 0; i < 6; i += 1) {
    tech += techCurve((race.tech[i] ?? 0) - (baseline[i] ?? 0));
  }
  // The two new fields use baseline 0. exp_tech3 does not move that baseline.
  for (const name of EXTRA_RESEARCH) {
    tech += techCurve(extraNumber(race.tech8, name, 0));
  }
  rows.push({ label: "Starting tech vs PRT baseline", points: -tech });
  const lrt = -(escalatedLrt(race.lrts) - escalatedLrt(PRTS_BY_ID[race.prt].baked));
  rows.push({ label: "LRTs vs PRT package", points: lrt });
  return rows.filter((row) => row.points !== 0 || row.label.startsWith("Starting pool"));
}

export function balance(race: Race, knownScore?: number): number {
  let sum = 0;
  for (const row of terms(race, knownScore)) sum += row.points;
  return sum;
}
