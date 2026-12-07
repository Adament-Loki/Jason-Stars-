/**
 * Battle math ported from craig-stars (MIT).
 * Copyright (c) 2022 sirgwain. https://github.com/sirgwain/craig-stars
 * The moves schedule is getMovesForRound(movementMq - 2, round0).
 */

export function chebyshev(ax: number, ay: number, bx: number, by: number): number {
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by));
}

/** speed is movement quarter-squares minus 2. round0 is zero-based and repeats every 4. */
export function getMovesForRound(speed: number, round0: number): number {
  const spd = Math.max(0, speed);
  const round = ((round0 % 4) + 4) % 4;
  const base = (spd + 2) >> 2;
  switch (spd & 3) {
    case 0:
      return round % 2 === 0 ? base + 1 : base;
    case 1:
      return round !== 2 ? base + 1 : base;
    case 2:
      return base;
    default:
      return round === 0 ? base + 1 : base;
  }
}

export function beamDamageAtDistance(
  damage: number,
  weaponRange: number,
  dist: number,
  beamDefense: number,
  dropoff: number,
): number {
  if (weaponRange > 0) {
    return Math.round(damage * (1 - (dist / weaponRange) * dropoff) * beamDefense);
  }
  return Math.round(damage * beamDefense);
}

export function torpedoAccuracy(
  base: number,
  jamming: number,
  computers: number,
  minAccuracy: number,
): number {
  if (base <= 0) return 0;
  const accuracy =
    jamming >= computers
      ? base * (1 - (jamming - computers))
      : base + (1 - base) * (computers - jamming);
  return Math.min(1, Math.max(minAccuracy, accuracy));
}

export type ArmorState = {
  armor: number;
  quantity: number;
  quantityDamaged: number;
  /** Damage points already on each damaged ship. */
  damage: number;
};

export type ArmorHit = {
  quantity: number;
  quantityDamaged: number;
  damage: number;
  destroyed: number;
  leftover: number;
  armorDamage: number;
};

/**
 * Spend armour damage, damaged ships first. `precision` 512 rounds the
 * stored remainder up to 1/512 of armour. `"exact"` keeps the fraction.
 */
export function applyArmorDamage(
  target: ArmorState,
  incoming: number,
  killLimit: number,
  precision: "exact" | 512,
): ArmorHit {
  if (incoming <= 0 || target.quantity <= 0) {
    return {
      quantity: target.quantity,
      quantityDamaged: target.quantityDamaged,
      damage: target.damage,
      destroyed: 0,
      leftover: 0,
      armorDamage: 0,
    };
  }
  const armor = target.armor;
  let remaining = incoming;
  const damaged = Math.min(target.quantity, target.quantityDamaged);
  const damagedArmor = Math.max(1, armor - target.damage);
  const damagedKills = Math.min(damaged, killLimit, Math.floor(remaining / damagedArmor));
  remaining -= damagedKills * damagedArmor;
  let stillDamaged = damaged - damagedKills;
  const healthy = Math.max(0, target.quantity - target.quantityDamaged);
  const healthyKills = Math.min(
    healthy,
    killLimit - damagedKills,
    Math.floor(remaining / Math.max(1, armor)),
  );
  remaining -= healthyKills * armor;
  const destroyed = damagedKills + healthyKills;
  const quantity = target.quantity - destroyed;
  const spent = Math.min(incoming, armor * target.quantity - target.damage * target.quantityDamaged);
  if (quantity <= 0) {
    return {
      quantity: 0,
      quantityDamaged: 0,
      damage: 0,
      destroyed,
      leftover: Math.max(0, remaining),
      armorDamage: Math.round(spent),
    };
  }
  if (destroyed >= killLimit) {
    return {
      quantity,
      quantityDamaged: stillDamaged,
      damage: stillDamaged === 0 ? 0 : target.damage,
      destroyed,
      leftover: Math.max(0, remaining),
      armorDamage: Math.round(incoming - remaining),
    };
  }
  if (remaining <= 0) {
    return {
      quantity,
      quantityDamaged: stillDamaged,
      damage: stillDamaged === 0 ? 0 : target.damage,
      destroyed,
      leftover: 0,
      armorDamage: Math.round(spent),
    };
  }
  const pooled = (remaining + target.damage * stillDamaged) / quantity;
  const stored = precision === 512 ? roundToSteps(pooled, armor, 512) : pooled;
  return {
    quantity,
    quantityDamaged: quantity,
    damage: Math.min(armor, stored),
    destroyed,
    leftover: 0,
    armorDamage: Math.round(spent),
  };
}

function roundToSteps(damage: number, armor: number, steps: number): number {
  const step = armor / steps;
  if (step <= 0) return damage;
  const count = Math.ceil(Math.max(1, damage) / step - 1e-9);
  return Math.min(steps - 1, Math.max(1, count)) * step;
}

export function attractiveness(input: {
  kind: "beam" | "sapper" | "torpedo";
  resources: number;
  boranium: number;
  quantity: number;
  armor: number;
  damage: number;
  quantityDamaged: number;
  shieldPool: number;
  deflector: number;
  accuracy: number;
  capital: boolean;
  accountForKillCap: boolean;
}): number {
  const quantity = Math.max(1, input.quantity);
  const armorLeft = Math.max(
    1,
    input.armor * quantity - input.damage * input.quantityDamaged,
  );
  const shields = input.shieldPool;
  const value = Math.min(100000, (input.boranium + input.resources) * quantity);
  if (input.kind === "sapper") {
    if (shields <= 0) return 0;
    return (value * input.deflector) / shields;
  }
  if (input.kind === "beam") {
    return (value * input.deflector) / (armorLeft + shields + 1);
  }
  const accuracy = input.accuracy;
  if (accuracy <= 0) return 0;
  const armorShots = (armorLeft * 2) / accuracy;
  const shieldShots = shields / (accuracy / 2 + (1 - accuracy) / 8);
  const multiplier = input.capital ? 2 : 1;
  const remainingShots = (armorLeft - (shieldShots * accuracy) / 2) / (accuracy * multiplier);
  let defense = Math.min(armorShots, shieldShots + remainingShots);
  if (input.accountForKillCap && quantity > 0) defense = Math.max(defense, quantity);
  if (defense <= 0) return 0;
  return value / defense;
}
