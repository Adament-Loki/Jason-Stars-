import type { DesignContext, EngineAdvice, ShipDesign } from "@jason-stars/contracts";
import { defaultBattleConfig } from "../battle/config.js";
import { buildDesign, starsMq, type CatalogPart, type DesignCatalog } from "../battle/design-stats.js";
import type { TechPart, TechRegistry } from "../research/library.js";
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
  const catalog = catalogFromRegistry(registry);
  const built = buildOrNull(design, ctx, catalog);
  if (!built) return null;
  const travelOnly = buildOrNull(withoutManeuver(design, registry), ctx, catalog);
  const fits = readFits(design, hull, registry);
  const travel = fits.filter((fit) => fit.part.engineRole === "travel" && fit.part.stats.ramScoop !== true);
  const slowest = travel.reduce<(typeof travel)[number] | null>((best, fit) => {
    if (!best) return fit;
    return numberStat(fit.part.stats.idealSpeed) < numberStat(best.part.stats.idealSpeed) ? fit : best;
  }, null);
  const slotCapacity = hull.slots.reduce((sum, slot) => sum + (slot.type === "Engine" ? slot.count : 0), 0);
  const currentMq = built.movementMq;
  const travelOnlyMq = travelOnly?.movementMq ?? currentMq;
  const nMin = smallestTravel(design, registry, ctx, catalog, slowest?.part.id ?? null, slotCapacity, config.engineAdvice.targetMq);
  const nUsable = smallestTravel(design, registry, ctx, catalog, slowest?.part.id ?? null, slotCapacity, config.engineAdvice.usableFloorMq);
  return {
    idealSpeed: built.idealSpeed > 0 ? built.idealSpeed : null,
    engineMass: slowest ? slowest.part.mass : 0,
    currentCount: built.numEngines,
    currentMq,
    travelOnlyMq,
    targetMq: config.engineAdvice.targetMq,
    usableFloorMq: config.engineAdvice.usableFloorMq,
    nMin,
    nUsable,
    slotCapacity,
    meetsTarget: built.numEngines > 0 && currentMq >= config.engineAdvice.targetMq,
    meetsFloor: built.numEngines > 0 && currentMq >= config.engineAdvice.usableFloorMq,
  };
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
    travelOnlyMq: currentMq,
    targetMq: input.targetMq,
    usableFloorMq: input.usableFloorMq,
    nMin,
    nUsable,
    slotCapacity: input.slotCapacity,
    meetsTarget: input.currentCount > 0 && currentMq >= input.targetMq,
    meetsFloor: input.currentCount > 0 && currentMq >= input.usableFloorMq,
  };
}

function smallestTravel(
  design: ShipDesign,
  registry: TechRegistry,
  ctx: DesignContext,
  catalog: DesignCatalog,
  travelPartId: string | null,
  slotCapacity: number,
  target: number,
): number | null {
  if (!travelPartId || slotCapacity <= 0) return null;
  for (let count = 1; count <= slotCapacity; count += 1) {
    const built = buildOrNull(withTravelCount(design, registry, travelPartId, count), ctx, catalog);
    if (built && built.movementMq >= target) return count;
  }
  return null;
}

function withTravelCount(design: ShipDesign, registry: TechRegistry, travelPartId: string, count: number): ShipDesign {
  const hull = registry.hulls.get(design.hullId);
  if (!hull) return design;
  const kept = design.slots.filter((row) => hull.slots[row.slotIndex]?.type !== "Engine");
  let remaining = count;
  const travelSlots: ShipDesign["slots"] = [];
  hull.slots.forEach((slot, slotIndex) => {
    if (slot.type !== "Engine" || remaining <= 0) return;
    const quantity = Math.min(slot.count, remaining);
    remaining -= quantity;
    travelSlots.push({ slotIndex, partId: travelPartId, quantity });
  });
  return { ...design, slots: [...kept, ...travelSlots] };
}

function withoutManeuver(design: ShipDesign, registry: TechRegistry): ShipDesign {
  return {
    ...design,
    slots: design.slots.map((slot) => {
      const part = slot.partId ? registry.parts.get(slot.partId) : undefined;
      if (part?.engineRole === "maneuver") return { ...slot, partId: null, quantity: 0 };
      return slot;
    }),
  };
}

function buildOrNull(design: ShipDesign, ctx: DesignContext, catalog: DesignCatalog) {
  try {
    return buildDesign(
      {
        id: design.id,
        owner: 1,
        name: design.name,
        hullId: design.hullId,
        slots: design.slots.flatMap((slot) => (
          slot.partId && slot.quantity > 0
            ? [{ slotIndex: slot.slotIndex, componentId: slot.partId, count: slot.quantity }]
            : []
        )),
      },
      { prt: ctx.prt, lrts: ctx.lrts },
      catalog,
      defaultBattleConfig,
    );
  } catch {
    return null;
  }
}

function catalogFromRegistry(registry: TechRegistry): DesignCatalog {
  const parts = new Map<string, CatalogPart>();
  for (const part of registry.parts.values()) {
    parts.set(part.id, catalogPart(part));
  }
  return { parts };
}

function catalogPart(part: TechPart): CatalogPart {
  const stats = part.stats;
  const mapped: CatalogPart = {
    id: part.id,
    name: part.name,
    kind: part.kind === "hull" ? "hull" : "component",
    mass: part.mass,
    cost: part.cost,
  };
  const hullType = hullTypeOf(part);
  if (hullType) mapped.hullType = hullType;
  if (part.engineRole) mapped.engineRole = part.engineRole;
  if (stats.ramScoop === true) mapped.ramScoop = true;
  const idealSpeed = numberOrUndef(stats.idealSpeed);
  const battleSpeedBonus = numberOrUndef(stats.battleSpeedBonus);
  const movementBonus = numberOrUndef(stats.movementBonus);
  if (idealSpeed !== undefined) mapped.idealSpeed = idealSpeed;
  if (battleSpeedBonus !== undefined) mapped.battleSpeedBonus = battleSpeedBonus;
  if (movementBonus !== undefined) mapped.movementBonus = movementBonus;
  return mapped;
}

function hullTypeOf(part: TechPart): string | undefined {
  if (!part.document || typeof part.document !== "object") return undefined;
  const value = (part.document as Record<string, unknown>).hullType;
  return typeof value === "string" ? value : undefined;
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

function numberOrUndef(value: unknown): number | undefined {
  return typeof value === "number" ? value : undefined;
}
