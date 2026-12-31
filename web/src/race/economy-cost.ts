import {
  AR_RES_DEFAULT,
  AR_RES_MAX,
  AR_RES_MIN,
  AR_RES_PER,
  ECONOMY,
  economyPoints,
  steppedPoints,
  type EconKey,
  type Race,
} from "@jason-stars/engine/race";

export type PointChange = {
  current: number;
  increase: number | null;
  decrease: number | null;
};

/** Point change from the existing economy formula. Positive refunds advantage points; negative costs them. */
export function economyPointChange(race: Race, key: EconKey): PointChange {
  const spec = ECONOMY.find((row) => row.key === key);
  const current = economyPoints(race, key);
  if (!spec) return { current, increase: null, decrease: null };
  return {
    current,
    increase: race[key] < spec.max ? economyPoints({ ...race, [key]: race[key] + 1 }, key) - current : null,
    decrease: race[key] > spec.min ? economyPoints({ ...race, [key]: race[key] - 1 }, key) - current : null,
  };
}

export function arResourcePointChange(value: number): PointChange {
  const current = steppedPoints(AR_RES_PER, value - AR_RES_DEFAULT);
  return {
    current,
    increase: value < AR_RES_MAX ? steppedPoints(AR_RES_PER, value + 1 - AR_RES_DEFAULT) - current : null,
    decrease: value > AR_RES_MIN ? steppedPoints(AR_RES_PER, value - 1 - AR_RES_DEFAULT) - current : null,
  };
}

export function pointChangeLabel(change: PointChange): string {
  const parts = [`Now ${signedPoints(change.current)}`];
  if (change.increase !== null) parts.push(`+ ${stepLabel(change.increase)}`);
  if (change.decrease !== null) parts.push(`− ${stepLabel(change.decrease)}`);
  return parts.join(" · ");
}

function signedPoints(points: number): string {
  if (points > 0) return `+${points}`;
  return String(points);
}

function stepLabel(delta: number): string {
  if (delta < 0) return `costs ${-delta}`;
  if (delta > 0) return `refunds ${delta}`;
  return "no change";
}
