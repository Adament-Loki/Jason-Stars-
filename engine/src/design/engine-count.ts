import type { DesignContext, EngineAdvice, ShipDesign } from "@jason-stars/contracts";
import { starsMq } from "../battle/design-stats.js";
import type { TechRegistry } from "../research/library.js";
import type { DesignConfig } from "./config.js";
import { readFits } from "./spec.js";

export function engineAdviceForDesign(
  design: ShipDesign,
  registry: TechRegistry,
  ctx: DesignContext,
  config: DesignConfig,
): EngineAdvice | null {
  const hull = registry.hulls.get(design.hullId);
  if (!hull || hull.category === "StarbaseHull") return null;
  const fits = readFits(design, hull, registry);
  const travel = fits.filter((fit) => fit.slotType === "Engine" && (fit.part.engineRole === "travel" || fit.part.engineRole === null));
  const travelEngines = travel.length > 0 ? travel : fits.filter((fit) => fit.part.engineRole === "travel");
  const slowest = travelEngines.reduce<(typeof travelEngines)[number] | null>((best, fit) => {
    if (!best) return fit;
    return numberStat(fit.part.stats.idealSpeed) < numberStat(best.part.stats.idealSpeed) ? fit : best;
  }, null);
  const currentCount = travelEngines.reduce((sum, fit) => sum + fit.quantity, 0);
  const engineMass = slowest ? slowest.part.mass : 0;
  const travelMass = travelEngines.reduce((sum, fit) => sum + fit.part.mass * fit.quantity, 0);
  const partMass = fits.reduce((sum, fit) => sum + fit.part.mass * fit.quantity, 0);
  const baseMass = hull.mass + partMass - travelMass;
  const otherBonus = fits.reduce((sum, fit) => {
    if (travelEngines.includes(fit)) return sum;
    return sum + numberStat(fit.part.stats.movementBonus) * fit.quantity;
  }, 0);
  const perEngineBonus = slowest ? numberStat(slowest.part.stats.movementBonus) : 0;
  const slotCapacity = hull.slots.reduce((sum, slot) => sum + (slot.type === "Engine" ? slot.count : 0), 0);
  return countEngines({
    idealSpeed: slowest ? numberStat(slowest.part.stats.idealSpeed) : null,
    engineMass,
    baseMass,
    movementBonus: otherBonus,
    perEngineBonus,
    warMonger: ctx.prt === "WM",
    currentCount,
    slotCapacity,
    minMq: config.movement.min,
    maxMq: config.movement.max,
    targetMq: config.engineAdvice.targetMq,
    usableFloorMq: config.engineAdvice.usableFloorMq,
  });
}

export function countEngines(input: {
  idealSpeed: number | null;
  engineMass: number;
  baseMass: number;
  movementBonus: number;
  perEngineBonus: number;
  warMonger: boolean;
  currentCount: number;
  slotCapacity: number;
  minMq: number;
  maxMq: number;
  targetMq: number;
  usableFloorMq: number;
}): EngineAdvice {
  const currentMq = mqAt(input, input.currentCount);
  const nMin = smallest(input, input.targetMq);
  const nUsable = smallest(input, input.usableFloorMq);
  return {
    idealSpeed: input.idealSpeed,
    engineMass: input.engineMass,
    currentCount: input.currentCount,
    currentMq,
    targetMq: input.targetMq,
    usableFloorMq: input.usableFloorMq,
    nMin,
    nUsable,
    slotCapacity: input.slotCapacity,
    meetsTarget: input.currentCount > 0 && currentMq >= input.targetMq,
    meetsFloor: input.currentCount > 0 && currentMq >= input.usableFloorMq,
  };
}

function smallest(
  input: {
    idealSpeed: number | null;
    engineMass: number;
    baseMass: number;
    movementBonus: number;
    perEngineBonus: number;
    warMonger: boolean;
    slotCapacity: number;
    minMq: number;
    maxMq: number;
  },
  target: number,
): number | null {
  if (input.idealSpeed === null || input.slotCapacity <= 0) return null;
  for (let count = 1; count <= input.slotCapacity; count += 1) {
    if (mqAt(input, count) >= target) return count;
  }
  return null;
}

function mqAt(
  input: {
    idealSpeed: number | null;
    engineMass: number;
    baseMass: number;
    movementBonus: number;
    perEngineBonus: number;
    warMonger: boolean;
    minMq: number;
    maxMq: number;
  },
  count: number,
): number {
  if (input.idealSpeed === null || count <= 0) return 0;
  const { idealSpeed, engineMass, baseMass, movementBonus, perEngineBonus, warMonger, minMq, maxMq } = input;
  return starsMq({
    idealSpeed,
    movementBonus: movementBonus + perEngineBonus * count,
    warMonger,
    mass: baseMass + engineMass * count,
    numEngines: count,
    minMq,
    maxMq,
    starbase: false,
  });
}

function numberStat(value: unknown): number {
  return typeof value === "number" ? value : 0;
}
