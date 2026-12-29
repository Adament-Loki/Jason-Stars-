import { LRTS, type Axis3 } from "./data.js";
import { axisCentre, planetHabitability } from "./hab.js";
import type { Race } from "./race.js";

/** Colonists on a new homeworld. */
export const HOMEWORLD_START_POP = 45_000;

/** Years the homeworld graph runs, including the starting year as year 0. */
export const HOMEWORLD_YEARS = 50;

const BASE_MAX_POP = 1_000_000;
const NO_EFFECT = "No population effect.";

export const AR_SURFACE_NOTE =
  "Alternate Reality lives on starbases; population capacity follows starbase size. This graph shows planet-surface rules only.";

export type PopulationModifier = {
  maxPopNum: number;
  maxPopDen: number;
  growthNum: number;
  growthDen: number;
  note: string;
};

export type AppliedModifier = PopulationModifier & { id: string };

export type PopulationFactors = {
  maxPopNum: number;
  maxPopDen: number;
  growthNum: number;
  growthDen: number;
  applied: AppliedModifier[];
};

export type HomeworldStartMode = "homeworld" | "preview";

export type HomeworldYear = { year: number; pop: number; maxPop: number };

/**
 * One row per PRT id and LRT id. Fractions are the population effect.
 * 1/1 with the no-effect note means the trait does not change this graph.
 */
export const POPULATION_MODIFIERS: Record<string, PopulationModifier> = {
  HE: { maxPopNum: 3, maxPopDen: 5, growthNum: 2, growthDen: 1, note: "Growth × 2 and maximum population × 3/5." },
  AR: { maxPopNum: 1, maxPopDen: 1, growthNum: 1, growthDen: 1, note: AR_SURFACE_NOTE },
  JoAT: { maxPopNum: 6, maxPopDen: 5, growthNum: 1, growthDen: 1, note: "Maximum population × 6/5." },
  IL: { maxPopNum: 1, maxPopDen: 1, growthNum: 1, growthDen: 1, note: NO_EFFECT },
  WM: { maxPopNum: 1, maxPopDen: 1, growthNum: 1, growthDen: 1, note: NO_EFFECT },
  ImprovedFuelEfficiency: { maxPopNum: 1, maxPopDen: 1, growthNum: 1, growthDen: 1, note: NO_EFFECT },
  NoRamScoopEngines: { maxPopNum: 1, maxPopDen: 1, growthNum: 1, growthDen: 1, note: NO_EFFECT },
  AdvancedTerraforming: { maxPopNum: 1, maxPopDen: 1, growthNum: 1, growthDen: 1, note: NO_EFFECT },
  CheapEngines: { maxPopNum: 1, maxPopDen: 1, growthNum: 1, growthDen: 1, note: NO_EFFECT },
  AdvancedRemoteMining: { maxPopNum: 1, maxPopDen: 1, growthNum: 1, growthDen: 1, note: NO_EFFECT },
  OnlyBasicRemoteMining: { maxPopNum: 11, maxPopDen: 10, growthNum: 1, growthDen: 1, note: "Maximum population × 11/10." },
  AdvancedStarbases: { maxPopNum: 1, maxPopDen: 1, growthNum: 1, growthDen: 1, note: NO_EFFECT },
  NoPenetratingSensors: { maxPopNum: 1, maxPopDen: 1, growthNum: 1, growthDen: 1, note: NO_EFFECT },
  GeneralizedResearch: { maxPopNum: 1, maxPopDen: 1, growthNum: 1, growthDen: 1, note: NO_EFFECT },
  UltimateRecycling: { maxPopNum: 1, maxPopDen: 1, growthNum: 1, growthDen: 1, note: NO_EFFECT },
  BleedingEdgeTechnology: { maxPopNum: 1, maxPopDen: 1, growthNum: 1, growthDen: 1, note: NO_EFFECT },
  MineralAlchemy: { maxPopNum: 1, maxPopDen: 1, growthNum: 1, growthDen: 1, note: NO_EFFECT },
  RegeneratingShields: { maxPopNum: 1, maxPopDen: 1, growthNum: 1, growthDen: 1, note: NO_EFFECT },
  AdvancedMinefields: { maxPopNum: 1, maxPopDen: 1, growthNum: 1, growthDen: 1, note: NO_EFFECT },
  NoConventionalBombs: { maxPopNum: 1, maxPopDen: 1, growthNum: 1, growthDen: 1, note: NO_EFFECT },
  NoCapitalShipMissiles: { maxPopNum: 1, maxPopDen: 1, growthNum: 1, growthDen: 1, note: NO_EFFECT },
  AdvancedCapitalShips: { maxPopNum: 1, maxPopDen: 1, growthNum: 1, growthDen: 1, note: NO_EFFECT },
};

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const next = x % y;
    x = y;
    y = next;
  }
  return x === 0 ? 1 : x;
}

function reduce(num: number, den: number): { num: number; den: number } {
  const divisor = gcd(num, den);
  return { num: num / divisor, den: den / divisor };
}

function showsInLegend(row: PopulationModifier): boolean {
  return row.maxPopNum !== row.maxPopDen || row.growthNum !== row.growthDen || row.note !== NO_EFFECT;
}

/** Multiply the PRT row and the LRT rows the race actually has. */
export function populationModifiers(race: Pick<Race, "prt" | "lrts">): PopulationFactors {
  const ids: string[] = [race.prt];
  const seen = new Set<string>([race.prt]);
  for (const lrt of LRTS) {
    if (!race.lrts.includes(lrt.id) || seen.has(lrt.id)) continue;
    seen.add(lrt.id);
    ids.push(lrt.id);
  }
  let maxNum = 1;
  let maxDen = 1;
  let growthNum = 1;
  let growthDen = 1;
  const applied: AppliedModifier[] = [];
  for (const id of ids) {
    const row = POPULATION_MODIFIERS[id];
    if (!row) continue;
    maxNum *= row.maxPopNum;
    maxDen *= row.maxPopDen;
    growthNum *= row.growthNum;
    growthDen *= row.growthDen;
    if (showsInLegend(row)) applied.push({ id, ...row });
  }
  const max = reduce(maxNum, maxDen);
  const growth = reduce(growthNum, growthDen);
  return { maxPopNum: max.num, maxPopDen: max.den, growthNum: growth.num, growthDen: growth.den, applied };
}

function div(numerator: bigint, denominator: bigint): number {
  return Number(numerator / denominator);
}

/** Positive habitability below 5% counts as 5%. Negative values stay negative. */
export function effectiveHabitability(habitability: number): number {
  const whole = Math.trunc(habitability);
  if (whole > 0 && whole < 5) return 5;
  return whole;
}

export function maxPopulation(habitability: number, maxNum: number, maxDen: number): number {
  const hab = effectiveHabitability(habitability);
  if (hab <= 0 || maxDen === 0) return 0;
  return div(BigInt(BASE_MAX_POP) * BigInt(hab) * BigInt(maxNum), 100n * BigInt(maxDen));
}

function homeworldPercent(race: Race): number {
  const planet: Axis3 = [
    race.imm[0] ? 100 : axisCentre(race.lo[0] ?? 0, race.hi[0] ?? 0),
    race.imm[1] ? 100 : axisCentre(race.lo[1] ?? 0, race.hi[1] ?? 0),
    race.imm[2] ? 100 : axisCentre(race.lo[2] ?? 0, race.hi[2] ?? 0),
  ];
  return planetHabitability(race, planet);
}

/** One year of population change. The race graph and the turn both use this. */
export function growPopulation(pop: number, maxPop: number, growth: number, hab: number, growthNum: number, growthDen: number): number {
  return growOne(pop, maxPop, growth, hab, growthNum, growthDen);
}

function growOne(pop: number, maxPop: number, growth: number, hab: number, growthNum: number, growthDen: number): number {
  if (hab < 0) {
    const killed = div(BigInt(pop) * BigInt(-hab), 1000n);
    const next = pop - killed;
    return next > 0 ? next : 0;
  }
  if (maxPop <= 0 || pop >= maxPop || growth <= 0 || hab === 0 || growthDen === 0) return pop;
  const quarter = div(BigInt(maxPop) * 25n, 100n);
  const grown =
    pop <= quarter
      ? div(BigInt(pop) * BigInt(growth) * BigInt(hab) * BigInt(growthNum), 10_000n * BigInt(growthDen))
      : div(
          BigInt(pop) * BigInt(growth) * BigInt(hab) * BigInt(growthNum) * 4n * BigInt(maxPop - pop),
          10_000n * BigInt(growthDen) * 3n * BigInt(maxPop),
        );
  if (grown <= 0) return pop;
  const next = pop + grown;
  return next > maxPop ? maxPop : next;
}

export function projectHomeworld(input: {
  race: Race;
  years?: number;
  startPop?: number;
  habitability?: number;
  startMode?: HomeworldStartMode;
}): HomeworldYear[] {
  const years = input.years === undefined ? HOMEWORLD_YEARS : Math.max(0, Math.trunc(input.years));
  const startPop = input.startPop === undefined ? HOMEWORLD_START_POP : Math.max(0, Math.trunc(input.startPop));
  const mode = input.startMode ?? "homeworld";
  const habitability = mode === "preview" ? (input.habitability ?? 100) : homeworldPercent(input.race);
  const factors = populationModifiers(input.race);
  const maxPop = maxPopulation(habitability, factors.maxPopNum, factors.maxPopDen);
  const hab = effectiveHabitability(habitability);
  const growth = Math.max(0, Math.trunc(input.race.growth));
  const series: HomeworldYear[] = [{ year: 0, pop: startPop, maxPop }];
  let pop = startPop;
  for (let year = 1; year <= years; year += 1) {
    pop = growOne(pop, maxPop, growth, hab, factors.growthNum, factors.growthDen);
    series.push({ year, pop, maxPop });
  }
  return series;
}

/** First year population reaches 90% of maximum, or null when it does not. */
export function ninetyPercentYear(series: readonly HomeworldYear[]): number | null {
  const maxPop = series[0]?.maxPop ?? 0;
  if (maxPop <= 0) return null;
  const goal = div(BigInt(maxPop) * 90n, 100n);
  for (const row of series) {
    if (row.pop >= goal) return row.year;
  }
  return null;
}
