import type { BattleConfig } from "@jason-stars/contracts";

/**
 * Temporary copy of the designer §4.8.1 stars kernel.
 * TODO(ship-designer): delete once computeDesignSpec lands. Do not call fitting.ts battleSpeed().
 */
export function starsMq(input: {
  idealSpeed: number;
  movementBonus: number;
  warMonger: boolean;
  mass: number;
  numEngines: number;
  minMq: number;
  maxMq: number;
  starbase: boolean;
}): number {
  if (input.starbase || input.numEngines <= 0) return 0;
  const penalty = Math.floor(Math.floor(input.mass / 70) / input.numEngines);
  const raw =
    input.idealSpeed -
    2 +
    input.movementBonus +
    (input.warMonger ? 2 : 0) -
    penalty;
  return Math.min(input.maxMq, Math.max(input.minMq, raw));
}

export type CatalogPart = {
  id: string;
  name: string;
  kind: "hull" | "component";
  hullType?: string;
  sizeRank?: number | null;
  mass: number;
  cost: { resources: number; ironium: number; boranium: number; germanium: number };
  armor?: number;
  shield?: number;
  initiative?: number;
  cargoCapacity?: number;
  fuelCapacity?: number;
  rangeBonus?: number;
  engineRole?: "travel" | "maneuver" | null;
  ramScoop?: boolean;
  idealSpeed?: number;
  battleSpeedBonus?: number;
  movementBonus?: number;
  initiativeBonus?: number;
  reduceMovement?: number;
  power?: number;
  range?: number;
  weaponInitiative?: number;
  accuracy?: number;
  gatling?: boolean;
  sapper?: boolean;
  capitalMissile?: boolean;
  bomb?: boolean;
  deflector?: number;
  capacitor?: number;
  jammer?: number;
  computer?: number;
  isWeapon?: boolean;
};

export type DesignCatalog = {
  parts: ReadonlyMap<string, CatalogPart>;
};

const BEAM_BONUS_CAP = 2.55;

export type BuiltDesign = {
  designId: string;
  name: string;
  owner: number;
  hullId: string;
  hullType: string;
  isStarbase: boolean;
  sizeRank: number | null;
  mass: number;
  armor: number;
  shields: number;
  cost: { resources: number; ironium: number; boranium: number; germanium: number };
  initiative: number;
  movementMq: number;
  torpedoJamming: number;
  computer: number;
  beamBonus: number;
  beamDefense: number;
  rangeBonusS: number;
  cargoCapacity: number;
  fuelCapacity: number;
  hasWeapons: boolean;
  hasBombs: boolean;
  reduceMovement: number;
  regenPerRound: number;
  idealSpeed: number;
  movementBonus: number;
  warMonger: boolean;
  numEngines: number;
  weaponSlots: {
    slotIndex: number;
    componentId: string;
    count: number;
    kind: "beam" | "torpedo";
    power: number;
    rangeS: number;
    initiative: number;
    accuracy?: number;
    gatling?: boolean;
    sapper?: boolean;
    capitalMissile?: boolean;
  }[];
};

export function buildDesign(
  design: { id: string; owner: number; name: string; hullId: string; slots: { slotIndex: number; componentId: string; count: number }[] },
  race: { prt: string; lrts: readonly string[] },
  catalog: DesignCatalog,
  config: BattleConfig,
): BuiltDesign {
  const hull = catalog.parts.get(design.hullId);
  if (!hull || hull.kind !== "hull") {
    throw new Error(`Unknown hull ${design.hullId}`);
  }
  const hullType = hull.hullType ?? "Ship";
  const isStarbase = hullType === "Starbase" || hullType === "OrbitalFort";
  const rs = race.lrts.includes("RegeneratingShields");
  const acs = race.lrts.includes("AdvancedCapitalShips");
  const ncsm = race.lrts.includes("NoCapitalShipMissiles");
  const wm = race.prt === "WM";
  let resources = hull.cost.resources;
  let ironium = hull.cost.ironium;
  let boranium = hull.cost.boranium;
  let germanium = hull.cost.germanium;
  let mass = hull.mass;
  let armor = hull.armor ?? 0;
  let shields = hull.shield ?? 0;
  let initiative = hull.initiative ?? 0;
  let cargo = hull.cargoCapacity ?? 0;
  let fuel = hull.fuelCapacity ?? 0;
  let reduce = hull.reduceMovement ?? 0;
  let movementBonus = hull.movementBonus ?? 0;
  let jam = 0;
  let computerProduct = 1;
  let capacitor = 1;
  let deflector = 1;
  let travelIdeal = 0;
  let maneuverIdeal = 0;
  let engines = 0;
  let hasManeuver = false;
  const weapons: BuiltDesign["weaponSlots"] = [];
  let hasBombs = false;

  for (const slot of [...design.slots].sort((a, b) => a.slotIndex - b.slotIndex)) {
    const part = catalog.parts.get(slot.componentId);
    if (!part) throw new Error(`Unknown component ${slot.componentId}`);
    const count = slot.count;
    resources += part.cost.resources * count;
    ironium += part.cost.ironium * count;
    boranium += part.cost.boranium * count;
    germanium += part.cost.germanium * count;
    mass += part.mass * count;
    shields += (part.shield ?? 0) * count;
    armor += (part.armor ?? 0) * count;
    initiative += (part.initiativeBonus ?? 0) * count;
    cargo += (part.cargoCapacity ?? 0) * count;
    fuel += (part.fuelCapacity ?? 0) * count;
    reduce = Math.max(reduce, part.reduceMovement ?? 0);
    movementBonus += (part.movementBonus ?? 0) * count;
    const capitalHull = hull.hullType === "CapitalShip";
    const scoop = capitalHull && part.ramScoop === true;
    if ((part.engineRole === "travel" || part.engineRole === "maneuver") && !scoop) engines += count;
    if (part.engineRole === "travel" && !scoop && (part.idealSpeed ?? 0) > travelIdeal) travelIdeal = part.idealSpeed ?? 0;
    if (part.engineRole === "maneuver") {
      hasManeuver = true;
      const ideal = (part.idealSpeed ?? 0) > 0 ? (part.idealSpeed ?? 0) : 6 + (part.battleSpeedBonus ?? 0);
      if (ideal > maneuverIdeal) maneuverIdeal = ideal;
    }
    if ((part.jammer ?? 0) > 0) jam = 1 - (1 - jam) * (1 - (part.jammer ?? 0)) ** count;
    if ((part.computer ?? 0) > 0) computerProduct *= (1 - (part.computer ?? 0)) ** count;
    if ((part.capacitor ?? 0) > 0) capacitor *= (1 + (part.capacitor ?? 0)) ** count;
    if ((part.deflector ?? 0) > 0) deflector *= (1 - (part.deflector ?? 0)) ** count;
    if (part.bomb) hasBombs = true;
    if (part.isWeapon && (part.power ?? 0) > 0) {
      const kind = (part.accuracy ?? 0) > 0 || part.capitalMissile ? "torpedo" : "beam";
      weapons.push({
        slotIndex: slot.slotIndex,
        componentId: part.id,
        count,
        kind,
        power: part.power ?? 0,
        rangeS: part.range ?? 0,
        initiative: part.weaponInitiative ?? 0,
        ...(part.accuracy !== undefined ? { accuracy: part.accuracy } : {}),
        ...(part.gatling ? { gatling: true } : {}),
        ...(part.sapper ? { sapper: true } : {}),
        ...(part.capitalMissile ? { capitalMissile: true } : {}),
      });
    }
  }

  if (wm) resources = Math.round(resources * 0.75);
  if (rs) {
    shields *= 1 + config.race.RegeneratingShields.shieldBonus;
    armor *= 1 - config.race.RegeneratingShields.armorPenalty;
  }
  if (acs && config.race.AdvancedCapitalShips.hulls.includes(design.hullId)) {
    armor *= 1 + config.race.AdvancedCapitalShips.armorBonus;
  }
  if (ncsm) capacitor *= 1 + config.race.NoCapitalShipMissiles.beamBonus;
  jam = Math.min(config.jammer.cap, jam);
  if (isStarbase) jam *= config.jammer.starbaseMultiplier;
  capacitor = Math.min(BEAM_BONUS_CAP, capacitor);
  const ideal = hasManeuver ? maneuverIdeal : travelIdeal;
  const movementMq = starsMq({
    idealSpeed: ideal,
    movementBonus,
    warMonger: wm,
    mass,
    numEngines: engines,
    minMq: config.speed.minMq,
    maxMq: config.speed.maxMq,
    starbase: isStarbase,
  });
  return {
    designId: design.id,
    name: design.name,
    owner: design.owner,
    hullId: design.hullId,
    hullType,
    isStarbase,
    sizeRank: hull.sizeRank ?? null,
    mass,
    armor,
    shields,
    cost: { resources, ironium, boranium, germanium },
    initiative,
    movementMq,
    torpedoJamming: jam,
    computer: 1 - computerProduct,
    beamBonus: capacitor,
    beamDefense: deflector,
    rangeBonusS: isStarbase ? (hull.rangeBonus ?? config.starbase.rangeBonusS) : 0,
    cargoCapacity: cargo,
    fuelCapacity: fuel,
    hasWeapons: weapons.length > 0,
    hasBombs,
    reduceMovement: reduce,
    regenPerRound: rs ? config.race.RegeneratingShields.regenPerRound : 0,
    idealSpeed: ideal,
    movementBonus,
    warMonger: wm,
    numEngines: engines,
    weaponSlots: weapons,
  };
}
