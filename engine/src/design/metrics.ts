import type { DesignSpec } from "@jason-stars/contracts";

export type MineralWeights = { ironium: number; boranium: number; germanium: number };

export type DerivedMetrics = {
  costEq: number;
  durability: number;
  durabilityPerRes: number;
  durabilityPerKt: number;
  beamDamagePerRound: number;
  torpedoDamagePerRound: number;
  damagePerRound: number;
  damagePerRes: number;
  ratingPerRes: number;
  effectiveDurabilityBeam: number;
  effectiveDurabilityTorpedo: number;
  cargoPerRes: number;
  rangePerRes: number;
  scanPerRes: number;
  fleetCount: number;
  fleetDurability: number;
  fleetDamage: number;
  fleetRating: number;
  fleetMinerals: number;
};

export function costEquivalent(spec: DesignSpec, weights: MineralWeights): number {
  return spec.cost.resources + weights.ironium * spec.cost.ironium + weights.boranium * spec.cost.boranium + weights.germanium * spec.cost.germanium;
}

export function deriveMetrics(spec: DesignSpec, weights: MineralWeights, budget: number): DerivedMetrics {
  const costEq = costEquivalent(spec, weights);
  const durability = spec.armor + spec.shield;
  const beamDamagePerRound = spec.weapons
    .filter((weapon) => weapon.kind === "beam")
    .reduce((sum, weapon) => sum + weapon.power * weapon.qty * spec.beamBonus, 0);
  const torpedoDamagePerRound = spec.weapons
    .filter((weapon) => weapon.kind === "torpedo")
    .reduce((sum, weapon) => sum + weapon.power * weapon.qty * Math.min(1, weapon.accuracy * (1 + spec.torpedoBonus)), 0);
  const damagePerRound = beamDamagePerRound + torpedoDamagePerRound;
  const ideal = spec.ranges.find((row) => row.warp === spec.idealWarp)?.empty ?? spec.rangeEmpty ?? 0;
  const perRes = (value: number) => (costEq > 0 ? value / costEq : 0);
  const fleetCount = costEq > 0 ? Math.floor(budget / costEq) : 0;
  const jammed = spec.jammer >= 1 ? 0 : 1 - spec.jammer;
  return {
    costEq,
    durability,
    durabilityPerRes: perRes(durability),
    durabilityPerKt: spec.mass > 0 ? durability / spec.mass : 0,
    beamDamagePerRound,
    torpedoDamagePerRound,
    damagePerRound,
    damagePerRes: perRes(damagePerRound),
    ratingPerRes: perRes(spec.rating) * 100,
    effectiveDurabilityBeam: spec.beamDefense > 0 ? durability / spec.beamDefense : durability,
    effectiveDurabilityTorpedo: jammed > 0 ? durability / jammed : durability,
    cargoPerRes: perRes(spec.cargo),
    rangePerRes: perRes(ideal) * 100,
    scanPerRes: perRes(spec.scanRange),
    fleetCount,
    fleetDurability: fleetCount * durability,
    fleetDamage: fleetCount * damagePerRound,
    fleetRating: fleetCount * spec.rating,
    fleetMinerals: fleetCount * (spec.cost.ironium + spec.cost.boranium + spec.cost.germanium),
  };
}
