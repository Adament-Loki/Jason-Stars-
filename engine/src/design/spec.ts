import type { DesignContext, DesignSpec, ShipDesign, TechLevels } from "@jason-stars/contracts";
import { battleSpeed, fuelMg, initiative, shipMaxWarp } from "../research/fitting.js";
import { shipCloakPercent } from "../research/combined.js";
import { FIELDS } from "../research/fields.js";
import { requirementLevels } from "../research/combined.js";
import type { TechPart, TechRegistry } from "../research/library.js";
import { resolveModifiers } from "./availability.js";
import type { DesignConfig } from "./config.js";
import { designCost } from "./cost.js";

export type Fit = {
  slotIndex: number;
  slotType: string;
  capacity: number;
  required: boolean;
  part: TechPart;
  quantity: number;
};

export function readFits(design: ShipDesign, hull: TechPart, registry: TechRegistry): Fit[] {
  const fits: Fit[] = [];
  for (const slot of design.slots) {
    const hullSlot = hull.slots[slot.slotIndex];
    const part = slot.partId ? registry.parts.get(slot.partId) : undefined;
    if (!hullSlot || !part || slot.quantity <= 0) continue;
    fits.push({
      slotIndex: slot.slotIndex,
      slotType: hullSlot.type,
      capacity: hullSlot.count,
      required: hullSlot.required,
      part,
      quantity: slot.quantity,
    });
  }
  return fits;
}

export function computeDesignSpec(
  design: ShipDesign,
  registry: TechRegistry,
  ctx: DesignContext,
  config: DesignConfig,
): DesignSpec {
  const hull = registry.hulls.get(design.hullId) ?? registry.parts.get(design.hullId);
  if (!hull) return emptySpec();
  const fits = readFits(design, hull, registry);
  const modifiers = resolveModifiers(ctx, config.raceModifiers);
  const expanded = expand(fits);
  const travel = fits.filter((fit) => fit.part.engineRole === "travel");
  const travelParts = travel.flatMap((fit) => copies(fit.part, fit.quantity));
  const maneuver = fits.find((fit) => fit.part.engineRole === "maneuver");
  const isStarbase = hull.category === "StarbaseHull";
  const partMass = fits.reduce((sum, fit) => sum + fit.part.mass * fit.quantity, 0);
  const totalMass = hull.mass + partMass;
  const cargo = stat(hull, "cargoCapacity") + sumStat(fits, "cargoBonus") ;
  const armor = (stat(hull, "armor") + sumStat(fits, "armor")) * modifiers.armorFactor;
  const shield = (stat(hull, "shield") + sumStat(fits, "shield")) * modifiers.shieldFactor;
  const fuelCapacity = stat(hull, "fuelCapacity") + sumStat(fits, "fuelBonus");
  const fuelGeneration = stat(hull, "fuelGeneration") + sumStat(fits, "fuelGeneration");
  const numTravelEngines = travel.reduce((sum, fit) => sum + fit.quantity, 0);
  const idealWarp = numTravelEngines === 0 ? null : Math.min(...travel.map((fit) => stat(fit.part, "idealSpeed")));
  const maxWarp = shipMaxWarp(travelParts);
  const capital = hullTypeOf(hull) === "CapitalShip";
  const hasScoop = travel.some((fit) => fit.part.stats.ramScoop === true);
  const battleEngines = fits.filter((fit) => fit.slotType === "ManeuverEngine" && fit.part.stats.ramScoop !== true);
  const battleIdeal = !capital || !hasScoop
    ? idealWarp ?? 0
    : battleEngines.some((fit) => fit.part.engineRole === "travel")
      ? Math.min(...battleEngines.filter((fit) => fit.part.engineRole === "travel").map((fit) => stat(fit.part, "idealSpeed")))
      : 0;
  const battleEngineCount = !capital || !hasScoop
    ? Math.max(1, numTravelEngines)
    : Math.max(1, battleEngines.reduce((sum, fit) => sum + fit.quantity, 0));
  const movementBonus = fits.reduce((sum, fit) => sum + stat(fit.part, "movementBonus") * fit.quantity, 0);
  const maneuverBonus = maneuver ? stat(maneuver.part, "battleSpeedBonus") * maneuver.quantity : 0;
  const repoSpeed = battleSpeed(hull, expanded, registry.config);
  const movement = isStarbase
    ? config.movement.min
    : config.movementModel === "stars"
      ? starsMovement({
          idealSpeed: battleIdeal,
          mass: totalMass,
          travelEngines: battleEngineCount,
          movementBonus,
          maneuverBonus,
          config,
        })
      : repoSpeed;
  const movementFull = isStarbase
    ? config.movement.min
    : config.movementModel === "stars"
      ? starsMovement({
          idealSpeed: battleIdeal,
          mass: totalMass + cargo,
          travelEngines: battleEngineCount,
          movementBonus,
          maneuverBonus,
          config,
        })
      : repoSpeed;
  const jammerValues = group(fits, "torpedoJamming");
  const jamCap = isStarbase ? config.jammerCap.starbase : config.jammerCap.ship;
  const jamMulti = isStarbase ? config.jammerMulti.starbase : config.jammerMulti.ship;
  const jammer = round4(round4(Math.min(1 - oneMinus(jammerValues), jamCap)) * jamMulti);
  const torpedoBonus = round4(1 - oneMinus(group(fits, "torpedoBonus")));
  const beamBonus = round4(Math.min(onePlus(group(fits, "beamBonus")), config.beamBonusCap));
  const beamDefense = round4(oneMinus(group(fits, "beamDefense")));
  const cloakUnits = sumStat(fits, "cloakUnits") + modifiers.builtInCloakUnits;
  const tachyon = fits.reduce((sum, fit) => sum + (fit.part.stats.reduceCloaking === true ? fit.quantity : 0), 0);
  const cloakBase = config.cloakModel === "percentSum"
    ? shipCloakPercent(expanded)
    : cloakPercentFromUnits(cloakUnits);
  const fullUnits = totalMass + cargo <= 0 ? cloakUnits : Math.round(cloakUnits * (totalMass / (totalMass + cargo)));
  const cloakFullBase = config.cloakModel === "percentSum" ? cloakBase : cloakPercentFromUnits(fullUnits);
  const cloakPercent = reduceCloaking(cloakBase, tachyon, config);
  const cloakFullPercent = reduceCloaking(cloakFullBase, tachyon, config);
  const weapons = weaponLines(fits);
  const hasWeapons = weapons.length > 0 || fits.some((fit) => fit.slotType === "Bomb" || fit.part.category === "Bomb");
  const rating = isStarbase
    ? ratingOf(fits, weapons, config.movement.min, beamBonus, config)
    : ratingOf(fits, weapons, ratingMove(movement, config), beamBonus, config);
  const scanRanges = scanValues(hull, fits, "scanRange");
  const penRanges = scanValues(hull, fits, "scanRangePen");
  const warpForRange = idealWarp ?? maxWarp;
  const efficiency = modifiers.fuelEfficiency === 0 ? 1 : modifiers.fuelEfficiency;
  const rangeEmpty = rangeAt(totalMass, fuelCapacity, warpForRange, travelParts, registry, efficiency);
  const rangeFull = rangeAt(totalMass + cargo, fuelCapacity, warpForRange, travelParts, registry, efficiency);
  const ranges = rangeTable(maxWarp, totalMass, totalMass + cargo, fuelCapacity, travelParts, registry, efficiency);
  const cost = designCost(hull, fits, ctx, registry, config).cost;
  return {
    cost,
    mass: totalMass,
    armor,
    shield,
    fuelCapacity,
    fuelGeneration,
    cargo,
    maxWarp,
    idealWarp,
    rangeEmpty,
    rangeFull,
    ranges,
    jammer,
    torpedoBonus: torpedoBonus === 1 && group(fits, "torpedoBonus").length === 0 ? 0 : torpedoBonus,
    beamBonus: group(fits, "beamBonus").length === 0 ? 1 : beamBonus,
    beamDefense: group(fits, "beamDefense").length === 0 ? 1 : beamDefense,
    cloakPercent,
    cloakFullPercent,
    initiative: initiative(hull, expanded),
    movement,
    movementFull,
    rating,
    scanRange: fourthRoot(scanRanges, modifiers.scanRangeFactor),
    penScanRange: fourthRoot(penRanges, modifiers.scanRangeFactor),
    hasWeapons,
    isStarbase,
    numTravelEngines,
    travelEngineId: travel[0]?.part.id ?? null,
    maneuverEngineId: maneuver?.part.id ?? null,
    weapons,
    requiredLevels: requiredLevels(hull, fits, registry, ctx.prt),
    utility: {
      mineLaying: sumStat(fits, "mineLayingRate") * (1 + stat(hull, "mineLayingBonus")),
      mining: sumStat(fits, "miningRate"),
      terraform: sumStat(fits, "terraformRate"),
      colonizer: fits.some((fit) => fit.part.stats.colonizer === true || fit.part.stats.colonizationModule === true),
      canJump: fits.some((fit) => fit.part.stats.canJump === true),
      shipRepair: sumStat(fits, "shipRepair"),
      dockCapacity: hull.stats.dockCapacity === undefined ? null : stat(hull, "dockCapacity"),
      maxPopulation: stat(hull, "maxPopulation"),
      repairBonus: stat(hull, "repairBonus") + sumStat(fits, "repairBonus"),
      rangeBonus: stat(hull, "rangeBonus"),
      ...orbitalSummary(fits),
    },
  };
}

function orbitalSummary(fits: ReturnType<typeof readFits>): {
  stargateSafeMass: number | null;
  stargateSafeRange: number | null;
  massDriverSpeed: number | null;
} {
  const gates = fits.filter((fit) => fit.part.stats.safeHullMass !== undefined || fit.part.stats.safeRange !== undefined);
  const drivers = fits.filter((fit) => typeof fit.part.stats.packetSpeed === "number");
  return {
    stargateSafeMass: bestLimit(gates.map((fit) => stat(fit.part, "safeHullMass"))),
    stargateSafeRange: bestLimit(gates.map((fit) => stat(fit.part, "safeRange"))),
    massDriverSpeed: drivers.length === 0 ? null : Math.max(...drivers.map((fit) => stat(fit.part, "packetSpeed"))),
  };
}

function bestLimit(values: number[]): number | null {
  if (values.length === 0) return null;
  if (values.some((value) => value < 0)) return -1;
  return Math.max(...values);
}

export function starsMovement(options: {
  idealSpeed: number;
  mass: number;
  travelEngines: number;
  movementBonus: number;
  maneuverBonus: number;
  config: DesignConfig;
}): number {
  const engines = Math.max(1, options.travelEngines);
  const drag = Math.floor(Math.floor(options.mass / options.config.movement.massPerEngine) / engines);
  const raw = options.idealSpeed + Math.ceil(options.movementBonus) - 2 - drag + options.maneuverBonus;
  return Math.min(options.config.movement.max, Math.max(options.config.movement.min, raw));
}

export function cloakPercentFromUnits(units: number): number {
  const amount = Math.max(0, Math.floor(units));
  if (amount <= 100) return Math.ceil(amount / 2);
  if (amount <= 300) return 50 + Math.floor((amount - 100) / 8);
  if (amount < 612) return 75 + Math.floor((amount - 300) / 24);
  if (amount <= 1124) return 88 + Math.floor((amount - 612) / 64);
  if (amount < 1380) return 96;
  if (amount < 1612) return 97;
  return 98;
}

export function fourthRoot(ranges: readonly number[], factor = 1): number {
  let sum = 0;
  for (const range of ranges) {
    const value = Math.trunc(range);
    if (value <= 0) continue;
    sum += value * value * value * value;
  }
  if (sum <= 0) return 0;
  const root = Math.floor(Math.sqrt(Math.floor(Math.sqrt(sum))));
  return Math.round(root * factor);
}

export function libraryVersion(registry: TechRegistry): string {
  let hash = 5381;
  for (const id of [...registry.parts.keys()].sort()) {
    const part = registry.parts.get(id);
    if (!part) continue;
    const text = `${id}:${part.cost.resources}:${part.mass}`;
    for (let index = 0; index < text.length; index += 1) {
      hash = (Math.imul(hash, 33) + text.charCodeAt(index)) | 0;
    }
  }
  return `scale42:${(hash >>> 0).toString(16)}`;
}

function ratingMove(speed: number, config: DesignConfig): number {
  return config.movement.min + ((speed - 1) * (config.movement.max - config.movement.min)) / 7;
}

function ratingOf(
  fits: readonly Fit[],
  weapons: DesignSpec["weapons"],
  move: number,
  beamBonus: number,
  config: DesignConfig,
): number {
  let beam = 0;
  for (const fit of fits) {
    if (fit.part.slotType !== "Beam") continue;
    let amount = stat(fit.part, "power") * fit.quantity * (stat(fit.part, "range") + 3) / 4;
    if (fit.part.stats.damageShieldsOnly === true) amount /= 3;
    beam += amount;
  }
  beam *= beamBonus === 0 ? 1 : beamBonus;
  beam += (beam * (move - config.ratingMovementNeutral)) / config.movement.max;
  let torp = 0;
  for (const weapon of weapons) {
    const fit = fits.find((item) => item.slotIndex === weapon.slotIndex && item.part.slotType === "Torpedo");
    if (!fit) continue;
    torp += stat(fit.part, "power") * fit.quantity * (stat(fit.part, "range") - 2) / 2;
  }
  let bomb = 0;
  for (const fit of fits) {
    if (fit.part.category !== "Bomb" && fit.slotType !== "Bomb") continue;
    bomb += (stat(fit.part, "killRate") * 10 + stat(fit.part, "structureDestroyRate")) * fit.quantity * 2;
  }
  return Math.round(beam + torp + bomb);
}

function rangeAt(
  mass: number,
  fuelCapacity: number,
  warp: number | null,
  engines: readonly TechPart[],
  registry: TechRegistry,
  efficiency: number,
): number | null {
  if (warp === null || engines.length === 0) return null;
  const fuel = fuelMg({
    shipMassKT: mass,
    warp,
    travelEngines: engines,
    distanceLy: 1000,
    config: registry.config,
  });
  if (fuel <= 0) return null;
  return Math.round((fuelCapacity / (fuel / efficiency)) * 1000);
}

function rangeTable(
  maxWarp: number | null,
  emptyMass: number,
  fullMass: number,
  fuelCapacity: number,
  engines: readonly TechPart[],
  registry: TechRegistry,
  efficiency: number,
): DesignSpec["ranges"] {
  if (maxWarp === null) return [];
  const rows = [];
  for (let warp = 4; warp <= maxWarp; warp += 1) {
    rows.push({
      warp,
      empty: rangeAt(emptyMass, fuelCapacity, warp, engines, registry, efficiency),
      full: rangeAt(fullMass, fuelCapacity, warp, engines, registry, efficiency),
    });
  }
  return rows;
}

export function reduceCloaking(percent: number, detectors: number, config: DesignConfig): number {
  if (detectors <= 0 || percent <= 0) return percent;
  const kept = Math.pow(1 - config.tachyon.perDetector, Math.sqrt(detectors));
  const floor = 1 - config.tachyon.maxReduction;
  return Math.round(percent * Math.max(kept, floor));
}

function requiredLevels(hull: TechPart, fits: readonly Fit[], registry: TechRegistry, prt: string): TechLevels {
  const levels = emptyLevels();
  const parts = [hull, ...fits.map((fit) => fit.part)];
  for (const part of parts) {
    const required = requirementLevels(part, (id) => registry.parts.get(id), prt);
    for (const field of FIELDS) levels[field] = Math.max(levels[field], required[field] ?? 0);
  }
  return levels;
}

function weaponLines(fits: readonly Fit[]): DesignSpec["weapons"] {
  const lines = [];
  for (const fit of fits) {
    if (fit.part.slotType !== "Beam" && fit.part.slotType !== "Torpedo") continue;
    const power = stat(fit.part, "power");
    if (power <= 0) continue;
    const rawAccuracy = stat(fit.part, "accuracy");
    const kind: "beam" | "torpedo" = fit.part.slotType === "Torpedo" ? "torpedo" : "beam";
    lines.push({
      partId: fit.part.id,
      qty: fit.quantity,
      slotIndex: fit.slotIndex,
      power,
      range: stat(fit.part, "range"),
      initiative: stat(fit.part, "initiative"),
      kind,
      accuracy: rawAccuracy > 1 ? rawAccuracy / 100 : rawAccuracy,
    });
  }
  return lines;
}

function scanValues(hull: TechPart, fits: readonly Fit[], key: "scanRange" | "scanRangePen"): number[] {
  const ranges: number[] = [];
  const hullRange = stat(hull, key);
  if (hullRange > 0) ranges.push(hullRange);
  for (const fit of fits) {
    const range = stat(fit.part, key);
    for (let count = 0; count < fit.quantity; count += 1) {
      if (range > 0) ranges.push(range);
    }
  }
  return ranges;
}

function group(fits: readonly Fit[], key: string): { v: number; n: number }[] {
  const counts = new Map<number, number>();
  for (const fit of fits) {
    const value = stat(fit.part, key);
    if (value === 0) continue;
    counts.set(value, (counts.get(value) ?? 0) + fit.quantity);
  }
  return [...counts].map(([v, n]) => ({ v, n }));
}

function oneMinus(items: readonly { v: number; n: number }[]): number {
  let product = 1;
  for (const item of items) product *= (1 - item.v) ** item.n;
  return product;
}

function onePlus(items: readonly { v: number; n: number }[]): number {
  let product = 1;
  for (const item of items) product *= (1 + item.v) ** item.n;
  return product;
}

function sumStat(fits: readonly Fit[], key: string): number {
  return fits.reduce((sum, fit) => sum + stat(fit.part, key) * fit.quantity, 0);
}

function hullTypeOf(hull: TechPart): string {
  if (!hull.document || typeof hull.document !== "object") return "";
  const value = (hull.document as { hullType?: unknown }).hullType;
  return typeof value === "string" ? value : "";
}

function stat(part: TechPart, key: string): number {
  if (key === "mass") return part.mass;
  const value = part.stats[key];
  return typeof value === "number" ? value : 0;
}

function expand(fits: readonly Fit[]): TechPart[] {
  return fits.flatMap((fit) => copies(fit.part, fit.quantity));
}

function copies(part: TechPart, quantity: number): TechPart[] {
  return Array.from({ length: quantity }, () => part);
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function emptyLevels(): TechLevels {
  return {
    energy: 0,
    weapons: 0,
    propulsion: 0,
    construction: 0,
    electronics: 0,
    biotechnology: 0,
    miniaturization: 0,
    planetary: 0,
  };
}

function emptySpec(): DesignSpec {
  return {
    cost: { resources: 0, ironium: 0, boranium: 0, germanium: 0 },
    mass: 0,
    armor: 0,
    shield: 0,
    fuelCapacity: 0,
    fuelGeneration: 0,
    cargo: 0,
    maxWarp: null,
    idealWarp: null,
    rangeEmpty: null,
    rangeFull: null,
    ranges: [],
    jammer: 0,
    torpedoBonus: 0,
    beamBonus: 1,
    beamDefense: 1,
    cloakPercent: 0,
    cloakFullPercent: 0,
    initiative: 0,
    movement: 0,
    movementFull: 0,
    rating: 0,
    scanRange: 0,
    penScanRange: 0,
    hasWeapons: false,
    isStarbase: false,
    numTravelEngines: 0,
    travelEngineId: null,
    maneuverEngineId: null,
    weapons: [],
    requiredLevels: emptyLevels(),
    utility: {
      mineLaying: 0,
      mining: 0,
      terraform: 0,
      colonizer: false,
      canJump: false,
      shipRepair: 0,
      dockCapacity: null,
      maxPopulation: 0,
      repairBonus: 0,
      rangeBonus: 0,
      stargateSafeMass: null,
      stargateSafeRange: null,
      massDriverSpeed: null,
    },
  };
}
