import type { CatalogPart, DesignCatalog } from "../battle/design-stats.js";
import type { TechPart, TechRegistry } from "../research/library.js";

function num(stats: Readonly<Record<string, unknown>>, key: string): number | undefined {
  const value = stats[key];
  return typeof value === "number" ? value : undefined;
}

function flag(stats: Readonly<Record<string, unknown>>, key: string): boolean {
  return stats[key] === true;
}

function fraction(value: number | undefined): number | undefined {
  if (value === undefined) return undefined;
  return value > 1 ? value / 100 : value;
}

function hullTypeOf(part: TechPart): string | undefined {
  if (!part.document || typeof part.document !== "object") return undefined;
  const value = (part.document as Record<string, unknown>).hullType;
  return typeof value === "string" ? value : undefined;
}

/** Same mapping the battle lab uses, kept in the engine so a turn can call `runBattle`. */
export function catalogFromRegistry(registry: TechRegistry): DesignCatalog {
  const parts = new Map<string, CatalogPart>();
  for (const part of registry.parts.values()) {
    const stats = part.stats;
    const power = num(stats, "power");
    const range = num(stats, "range");
    const initiative = num(stats, "initiative");
    const weapon =
      part.slotType === "Beam" ||
      part.slotType === "Torpedo" ||
      part.category === "BeamWeapon" ||
      part.category === "Torpedo" ||
      (power !== undefined && power > 0 && range !== undefined);
    const accuracy = fraction(num(stats, "accuracy"));
    const deflector = num(stats, "beamDefense");
    const capacitor = num(stats, "beamBonus");
    const jammer = num(stats, "torpedoJamming");
    const computer = num(stats, "torpedoBonus");
    const idealSpeed = num(stats, "idealSpeed");
    const battleSpeedBonus = num(stats, "battleSpeedBonus");
    const movementBonus = num(stats, "movementBonus");
    const initiativeBonus = num(stats, "initiativeBonus");
    const reduceMovement = num(stats, "reduceMovement");
    const armor = num(stats, "armor");
    const shield = num(stats, "shield");
    const cargoCapacity = num(stats, "cargoCapacity");
    const fuelCapacity = num(stats, "fuelCapacity");
    const rangeBonus = num(stats, "rangeBonus");
    const hullType = hullTypeOf(part);
    const mapped: CatalogPart = {
      id: part.id,
      name: part.name,
      kind: part.kind === "hull" ? "hull" : "component",
      mass: part.mass,
      cost: part.cost,
    };
    if (hullType) mapped.hullType = hullType;
    if (part.sizeRank !== null) mapped.sizeRank = part.sizeRank;
    if (armor !== undefined) mapped.armor = armor;
    if (shield !== undefined) mapped.shield = shield;
    if (initiative !== undefined) mapped.initiative = initiative;
    if (cargoCapacity !== undefined) mapped.cargoCapacity = cargoCapacity;
    if (fuelCapacity !== undefined) mapped.fuelCapacity = fuelCapacity;
    if (rangeBonus !== undefined) mapped.rangeBonus = rangeBonus;
    if (part.engineRole) mapped.engineRole = part.engineRole;
    if (flag(stats, "ramScoop")) mapped.ramScoop = true;
    if (idealSpeed !== undefined) mapped.idealSpeed = idealSpeed;
    if (battleSpeedBonus !== undefined) mapped.battleSpeedBonus = battleSpeedBonus;
    if (movementBonus !== undefined) mapped.movementBonus = movementBonus;
    if (initiativeBonus !== undefined) mapped.initiativeBonus = initiativeBonus;
    if (reduceMovement !== undefined) mapped.reduceMovement = reduceMovement;
    if (power !== undefined) mapped.power = power;
    if (range !== undefined) mapped.range = range;
    if (initiative !== undefined && weapon) mapped.weaponInitiative = initiative;
    if (accuracy !== undefined) mapped.accuracy = accuracy;
    if (flag(stats, "hitsAllTargets")) mapped.gatling = true;
    if (flag(stats, "damageShieldsOnly")) mapped.sapper = true;
    if (flag(stats, "capitalShipMissile")) mapped.capitalMissile = true;
    if (flag(stats, "bomb")) mapped.bomb = true;
    if (deflector !== undefined) mapped.deflector = deflector;
    if (capacitor !== undefined) mapped.capacitor = capacitor;
    if (jammer !== undefined) mapped.jammer = jammer;
    if (computer !== undefined) mapped.computer = computer;
    if (weapon) mapped.isWeapon = true;
    parts.set(part.id, mapped);
  }
  return { parts };
}
