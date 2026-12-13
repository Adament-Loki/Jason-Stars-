import {
  AXIS,
  DEF_CENTRE,
  HAB_DIVISOR,
  PASS_WEIGHT,
  TERRA,
  type Axis3,
  type Imm3,
} from "./data.js";
import { floorDiv } from "./int.js";

/**
 * Analytic integral of cluster_weight over [a, b] ∩ [0, 200].
 * cluster_weight(v) = 2 - |v - 100| / 100.
 */
export function clusterWeight(v: number): number {
  return 2 - Math.abs(v - DEF_CENTRE) / 100;
}

function leftAntiderivative(x: number): number {
  return x + (x * x) / 200;
}

function rightAntiderivative(x: number): number {
  return 3 * x - (x * x) / 200;
}

export function integCluster(a: number, b: number): number {
  const lo = Math.max(0, a);
  const hi = Math.min(AXIS, b);
  if (hi <= lo) return 0;
  if (hi <= DEF_CENTRE) return leftAntiderivative(hi) - leftAntiderivative(lo);
  if (lo >= DEF_CENTRE) return rightAntiderivative(hi) - rightAntiderivative(lo);
  return (
    leftAntiderivative(DEF_CENTRE) -
    leftAntiderivative(lo) +
    (rightAntiderivative(hi) - rightAntiderivative(DEF_CENTRE))
  );
}

/** centre = (hi - lo) // 2 + lo */
export function axisCentre(lo: number, hi: number): number {
  return floorDiv(hi - lo, 2) + lo;
}

type Sample = { h: number; weight: number };

function axisSamples(lo: number, hi: number, immune: boolean, reach: number): Sample[] {
  if (immune) return [{ h: DEF_CENTRE, weight: integCluster(0, AXIS) }];
  const centre = axisCentre(lo, hi);
  const reachLo = Math.max(0, lo - reach);
  const reachHi = Math.min(AXIS, hi + reach);
  const snapLo = Math.max(reachLo, centre - reach);
  const snapHi = Math.min(reachHi, centre + reach);
  const samples: Sample[] = [];
  if (snapHi > snapLo) samples.push({ h: centre, weight: integCluster(snapLo, snapHi) });
  for (let v = 0; v <= AXIS; v += 1) {
    const a = v === 0 ? 0 : v - 0.5;
    const b = v === AXIS ? AXIS : v + 0.5;
    const segs: Array<[number, number]> = [];
    if (reachLo < snapLo) segs.push([Math.max(a, reachLo), Math.min(b, snapLo)]);
    if (snapHi < reachHi) segs.push([Math.max(a, snapHi), Math.min(b, reachHi)]);
    for (const [x, y] of segs) {
      if (y <= x) continue;
      const weight = integCluster(x, y);
      if (weight <= 0) continue;
      const mid = 0.5 * (x + y);
      let off = centre - mid;
      if (Math.abs(off) <= reach) continue;
      off = off < 0 ? off + reach : off - reach;
      samples.push({ h: centre - off, weight });
    }
  }
  return samples;
}

type Scored = { inRange: boolean; sq: number; factor: number };

function axisTerms(lo: number, hi: number, immune: boolean, h: number): Scored {
  if (immune) return { inRange: true, sq: 10000, factor: 1 };
  const centre = axisCentre(lo, hi);
  if (!(lo <= h && h <= hi)) return { inRange: false, sq: 0, factor: 1 };
  const rad = centre > h ? centre - lo : hi - centre;
  const distance = Math.abs(h - centre);
  const closeness = 100 - (rad !== 0 ? (distance * 100) / rad : 0);
  const sq = closeness * closeness;
  const poor = 2 * distance - rad;
  const factor = poor > 0 && rad !== 0 ? (2 * rad - poor) / (2 * rad) : 1;
  return { inRange: true, sq, factor };
}

/**
 * The triple sum separates: val^2 = ((sq0+sq1+sq2)/3) * (f0*f1*f2)^2,
 * so the pass total is (1/3) * Σ_i Σ_j Σ_k of that product of weights.
 */
function passTotal(groups: Array<{ sumA: number; sumB: number }>): number {
  const g0 = groups[0];
  const g1 = groups[1];
  const g2 = groups[2];
  if (!g0 || !g1 || !g2) return 0;
  const mixed =
    g0.sumB * g1.sumA * g2.sumA + g0.sumA * g1.sumB * g2.sumA + g0.sumA * g1.sumA * g2.sumB;
  return mixed / 3;
}

function scoreSamples(lo: number, hi: number, immune: boolean, samples: Sample[]): { sumA: number; sumB: number } {
  let sumA = 0;
  let sumB = 0;
  for (const sample of samples) {
    const scored = axisTerms(lo, hi, immune, sample.h);
    if (!scored.inRange) continue;
    const weighted = scored.factor * scored.factor * sample.weight;
    sumA += weighted;
    sumB += scored.sq * weighted;
  }
  return { sumA, sumB };
}

export type HabitabilityInput = {
  lo: Axis3;
  hi: Axis3;
  imm: Imm3;
};

const innateCache = new Map<string, number>();

function cacheKey(input: HabitabilityInput): string {
  return `${input.lo.join(",")}|${input.hi.join(",")}|${input.imm.map((flag) => (flag ? 1 : 0)).join(",")}`;
}

/** trunc(total / 10 + 0.5), cached by (lo, hi, imm). */
export function innate(input: HabitabilityInput): number {
  const key = cacheKey(input);
  const cached = innateCache.get(key);
  if (cached !== undefined) return cached;
  let total = 0;
  for (let pass = 0; pass < TERRA.length; pass += 1) {
    const reach = TERRA[pass];
    const weight = PASS_WEIGHT[pass];
    if (reach === undefined || weight === undefined) continue;
    const groups = [0, 1, 2].map((axis) => {
      const lo = input.lo[axis];
      const hi = input.hi[axis];
      const immune = input.imm[axis];
      if (lo === undefined || hi === undefined || immune === undefined) return { sumA: 0, sumB: 0 };
      return scoreSamples(lo, hi, immune, axisSamples(lo, hi, immune, reach));
    });
    total += passTotal(groups) * weight;
  }
  const value = Math.trunc(total / 10 + 0.5);
  innateCache.set(key, value);
  return value;
}

/** H = innate // 2_000_000 */
export function habitability(input: HabitabilityInput): number {
  return floorDiv(innate(input), HAB_DIVISOR);
}

/**
 * Habitability percent of one world, using the same range centres as the race score.
 * 100 at the centre, 0 on an edge, negative past an edge. An immune axis does not reduce it.
 * The homeworld sits on the centres, so it is 100%.
 */
export function planetHabitability(input: HabitabilityInput, planet: Axis3): number {
  let worst = 100;
  for (let axis = 0; axis < 3; axis += 1) {
    const lo = input.lo[axis];
    const hi = input.hi[axis];
    const immune = input.imm[axis];
    const value = planet[axis];
    if (lo === undefined || hi === undefined || immune === undefined || value === undefined) return 0;
    if (immune) continue;
    const centre = axisCentre(lo, hi);
    if (!(lo <= value && value <= hi)) {
      const edge = value < lo ? lo : hi;
      const past = Math.abs(value - edge);
      const span = Math.abs(centre - edge);
      const negative = -Math.max(1, Math.trunc((past * 100) / (span === 0 ? 1 : span)));
      if (negative < worst) worst = negative;
      continue;
    }
    const rad = centre >= value ? centre - lo : hi - centre;
    const distance = Math.abs(value - centre);
    const closeness = rad === 0 ? 100 : 100 - Math.trunc((distance * 100) / rad);
    if (closeness < worst) worst = closeness;
  }
  return worst;
}
