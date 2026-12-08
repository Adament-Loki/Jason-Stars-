import { roundHalfAway } from "../race/int.js";
import type { ResearchConfig } from "./config.js";
import { researchPool } from "./costs.js";
import { FIELDS, emptyLevels, type Field } from "./fields.js";

export function evenAllocation(): Record<Field, number> {
  const allocation = emptyLevels(13);
  allocation.planetary = 9;
  return allocation;
}

export function largestRemainder(total: number, weights: Readonly<Record<Field, number>>): Record<Field, number> {
  const shares = emptyLevels(0);
  if (total <= 0) return shares;
  const active = FIELDS.filter((field) => weights[field] > 0);
  const sum = active.reduce((totalWeight, field) => totalWeight + weights[field], 0);
  if (sum <= 0) return splitEvenly(total, FIELDS.filter((field) => weights[field] === 0));
  const rows = active.map((field) => {
    const exact = (total * weights[field]) / sum;
    const floor = Math.floor(exact);
    return { field, floor, frac: exact - floor };
  });
  let left = total - rows.reduce((used, row) => used + row.floor, 0);
  const order = new Map(FIELDS.map((field, index) => [field, index]));
  const ranked = [...rows].sort((a, b) => {
    if (b.frac !== a.frac) return b.frac - a.frac;
    return (order.get(a.field) ?? 0) - (order.get(b.field) ?? 0);
  });
  const extra = new Set<Field>();
  for (const row of ranked) {
    if (left <= 0) break;
    extra.add(row.field);
    left -= 1;
  }
  for (const row of rows) shares[row.field] = row.floor + (extra.has(row.field) ? 1 : 0);
  return shares;
}

export function splitEvenly(total: number, fields: readonly Field[]): Record<Field, number> {
  const shares = emptyLevels(0);
  if (total <= 0 || fields.length === 0) return shares;
  const ordered = FIELDS.filter((field) => fields.includes(field));
  const base = Math.floor(total / ordered.length);
  let left = total - base * ordered.length;
  for (const field of ordered) {
    shares[field] = base + (left > 0 ? 1 : 0);
    if (left > 0) left -= 1;
  }
  return shares;
}

export function normalizedGrWeights(config: ResearchConfig, primary: Field): Record<Field, number> {
  const raw = grRawWeights(config, primary);
  const total = FIELDS.reduce((sum, field) => sum + raw[field], 0);
  const weights = emptyLevels(0);
  for (const field of FIELDS) weights[field] = (raw[field] * 100) / total;
  return weights;
}

export function grRawWeights(config: ResearchConfig, primary: Field): Record<Field, number> {
  const weights = emptyLevels(config.generalizedResearch.grOtherPct);
  weights[primary] = config.generalizedResearch.grPrimaryPct;
  return weights;
}

export function formatWeight(weight: number): string {
  const rounded = Math.round(weight * 10) / 10;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return `${text}%`;
}

export type SpendPlan = {
  pool: number;
  shares: Record<Field, number>;
  refunded: number;
};

export function planResearchSpend(options: {
  resources: number;
  budgetPct: number;
  allocation: Record<Field, number>;
  levels: Record<Field, number>;
  config: ResearchConfig;
  generalized: boolean;
  grPrimary: Field;
}): SpendPlan {
  const pool = researchPool(options.resources, options.budgetPct);
  if (pool <= 0) return { pool: 0, shares: emptyLevels(0), refunded: 0 };
  const nominal = options.generalized
    ? grRawWeights(options.config, options.grPrimary)
    : { ...options.allocation };
  const open = FIELDS.filter((field) => options.levels[field] < options.config.maxLevel);
  if (open.length === 0) return { pool, shares: emptyLevels(0), refunded: pool };

  const weights = options.generalized
    ? grWeightsAfterMax(nominal, options.levels, options.config, options.grPrimary)
    : nominal;
  if (options.generalized) {
    const weightSum = FIELDS.reduce((sum, field) => sum + weights[field], 0);
    const target = Math.round((pool * weightSum) / 100);
    const shares = largestRemainder(target, weights);
    const efficiency = options.config.generalizedResearch.lockedFieldEfficiency;
    if (efficiency !== 1) {
      for (const field of FIELDS) {
        if (field === options.grPrimary) continue;
        shares[field] = roundHalfAway(shares[field] * efficiency);
      }
    }
    return { pool, shares, refunded: 0 };
  }

  const provisional = largestRemainder(pool, weights);
  if (options.config.maxedFieldPolicy === "refund") {
    let refunded = 0;
    for (const field of FIELDS) {
      if (options.levels[field] >= options.config.maxLevel) {
        refunded += provisional[field];
        provisional[field] = 0;
      }
    }
    return { pool, shares: provisional, refunded };
  }

  let extra = 0;
  for (const field of FIELDS) {
    if (options.levels[field] >= options.config.maxLevel) {
      extra += provisional[field];
      provisional[field] = 0;
    }
  }
  if (extra === 0) return { pool, shares: provisional, refunded: 0 };
  const receivers = FIELDS.filter((field) => options.levels[field] < options.config.maxLevel);
  const receiverWeight = emptyLevels(0);
  let weightSum = 0;
  for (const field of receivers) {
    receiverWeight[field] = weights[field];
    weightSum += weights[field];
  }
  const addition = weightSum > 0 ? largestRemainder(extra, receiverWeight) : splitEvenly(extra, receivers);
  for (const field of receivers) provisional[field] += addition[field];
  return { pool, shares: provisional, refunded: 0 };
}

function grWeightsAfterMax(
  nominal: Record<Field, number>,
  levels: Record<Field, number>,
  config: ResearchConfig,
  primary: Field,
): Record<Field, number> {
  const weights = { ...nominal };
  for (const field of FIELDS) {
    if (field === primary) continue;
    if (levels[field] >= config.maxLevel) {
      weights[primary] += weights[field];
      weights[field] = 0;
    }
  }
  if (levels[primary] >= config.maxLevel) {
    const pile = weights[primary];
    weights[primary] = 0;
    const open = FIELDS.filter((field) => field !== primary && levels[field] < config.maxLevel);
    if (open.length === 0) return weights;
    const share = pile / open.length;
    for (const field of open) weights[field] += share;
  }
  return weights;
}
