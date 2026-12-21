import type { DesignContext, DesignCost, ShipDesign } from "@jason-stars/contracts";
import { derivedCombination } from "../research/combined.js";
import type { ResearchConfig } from "../research/config.js";
import type { TechCost, TechPart, TechRegistry } from "../research/library.js";
import type { DesignConfig } from "./config.js";
import { resolveModifiers } from "./availability.js";

export type FittedPart = {
  part: TechPart;
  quantity: number;
};

const ZERO: DesignCost = { resources: 0, ironium: 0, boranium: 0, germanium: 0 };

export function discountFactor(miniaturizationLevel: number, config: ResearchConfig): number {
  const discount = Math.min(config.miniaturization.maxDiscount, config.miniaturization.discountPerLevel * miniaturizationLevel);
  return 1 - discount;
}

export function designCost(
  hull: TechPart,
  fitted: readonly FittedPart[],
  ctx: DesignContext,
  registry: TechRegistry,
  designConfig: DesignConfig,
): { cost: DesignCost; raw: DesignCost } {
  const factor = discountFactor(ctx.techLevels.miniaturization, registry.config);
  const modifiers = resolveModifiers(ctx, designConfig.raceModifiers);
  const starbase = hull.category === "StarbaseHull";
  const raw = { ...ZERO };
  add(raw, scale(listCost(hull, registry), factor));
  for (const fit of fitted) {
    let sb = 1;
    if (starbase && fit.part.category !== "Orbital") {
      sb = designConfig.starbaseComponentCostFactor * modifiers.starbaseCostFactor;
    }
    const fitted = scale(listCost(fit.part, registry), factor * fit.quantity * sb);
    if (fit.part.category === "Engine" && ctx.lrts.includes("CheapEngines")) {
      fitted.resources *= designConfig.cheapEngineResourceFactor;
    }
    add(raw, fitted);
  }
  return {
    raw,
    cost: {
      resources: Math.ceil(raw.resources),
      ironium: Math.ceil(raw.ironium),
      boranium: Math.ceil(raw.boranium),
      germanium: Math.ceil(raw.germanium),
    },
  };
}

function listCost(part: TechPart, registry: TechRegistry): TechCost {
  if (!part.combination) return part.cost;
  const pieces = part.constituents
    .map((id) => registry.parts.get(id))
    .filter((item): item is TechPart => item !== undefined);
  return derivedCombination(part, pieces).cost;
}

function scale(cost: TechCost, factor: number): DesignCost {
  return {
    resources: cost.resources * factor,
    ironium: cost.ironium * factor,
    boranium: cost.boranium * factor,
    germanium: cost.germanium * factor,
  };
}

function add(target: DesignCost, extra: DesignCost): void {
  target.resources += extra.resources;
  target.ironium += extra.ironium;
  target.boranium += extra.boranium;
  target.germanium += extra.germanium;
}

/** Craig-stars StarbaseUpgradeCost: cancel shared quantities, rebate by category, ceil, never refund. */
export function upgradeCost(
  oldDesign: ShipDesign,
  newDesign: ShipDesign,
  registry: TechRegistry,
  ctx: DesignContext,
  designConfig: DesignConfig,
): { ok: true; cost: DesignCost } | { ok: false; message: string } {
  const oldHull = registry.hulls.get(oldDesign.hullId);
  const newHull = registry.hulls.get(newDesign.hullId);
  if (!oldHull) return { ok: false, message: `Starbase hull ${oldDesign.hullId} was not found.` };
  if (!newHull) return { ok: false, message: `Starbase hull ${newDesign.hullId} was not found.` };
  if (oldDesign.hullId === newDesign.hullId && sameStacks(oldDesign, newDesign)) {
    return { ok: true, cost: { ...ZERO } };
  }
  const oldParts = tally(oldDesign, registry);
  if (!oldParts.ok) return oldParts;
  const newParts = tally(newDesign, registry);
  if (!newParts.ok) return newParts;
  let cost = zero();
  if (oldDesign.hullId !== newDesign.hullId) {
    const next = unitCost(newHull, ctx, registry);
    const previous = scale(unitCost(oldHull, ctx, registry), designConfig.starbaseHullRefundFactor);
    cost = addCost(next, scale(previous, -1));
  }
  const oldLeft = new Map(oldParts.counts);
  const newLeft = new Map(newParts.counts);
  for (const [id, quantity] of newLeft) {
    const previous = oldLeft.get(id) ?? 0;
    if (previous === quantity) {
      oldLeft.delete(id);
      newLeft.delete(id);
    } else if (quantity > previous) {
      newLeft.set(id, quantity - previous);
      oldLeft.delete(id);
    } else {
      oldLeft.set(id, previous - quantity);
      newLeft.delete(id);
    }
  }
  const factor = resolveModifiers(ctx, designConfig.raceModifiers).starbaseCostFactor;
  if (oldLeft.size === 0) {
    for (const id of sortedIds(newLeft, registry)) {
      const part = registry.parts.get(id);
      if (!part) continue;
      cost = addCost(cost, componentCost(part, newLeft.get(id) ?? 0, ctx, registry, designConfig));
    }
    return { ok: true, cost: finish(cost, factor) };
  }
  const categories = new Set<string>();
  const oldByCategory = group(oldLeft, registry, categories);
  const newByCategory = group(newLeft, registry, categories);
  let minimum = zero();
  for (const category of [...categories].sort()) {
    const oldCost = sumCategory(oldByCategory.get(category) ?? [], oldLeft, registry, ctx, designConfig);
    const newCost = sumCategory(newByCategory.get(category) ?? [], newLeft, registry, ctx, designConfig);
    cost = addCost(cost, scale(subCost(newCost, oldCost), 0.7));
    const floor = maxCost(scale(newCost, 0.2), subCost(scale(newCost, 0.3), scale(oldCost, 0.1)));
    cost = addCost(cost, floor);
    minimum = addCost(minimum, floor);
  }
  return { ok: true, cost: finish(maxCost(cost, minimum), factor) };
}

function tally(design: ShipDesign, registry: TechRegistry): { ok: true; counts: Map<string, number> } | { ok: false; message: string } {
  const counts = new Map<string, number>();
  for (const slot of design.slots) {
    if (!slot.partId || slot.quantity <= 0) continue;
    const part = registry.parts.get(slot.partId);
    if (!part) return { ok: false, message: `Component ${slot.partId} was not found.` };
    counts.set(slot.partId, (counts.get(slot.partId) ?? 0) + slot.quantity);
  }
  return { ok: true, counts };
}

function sameStacks(left: ShipDesign, right: ShipDesign): boolean {
  const key = (design: ShipDesign) =>
    design.slots
      .filter((slot) => slot.partId && slot.quantity > 0)
      .map((slot) => `${slot.partId}:${slot.quantity}`)
      .sort()
      .join("|");
  return key(left) === key(right);
}

function unitCost(part: TechPart, ctx: DesignContext, registry: TechRegistry): DesignCost {
  return scale(listCost(part, registry), discountFactor(ctx.techLevels.miniaturization, registry.config));
}

function componentCost(part: TechPart, quantity: number, ctx: DesignContext, registry: TechRegistry, designConfig: DesignConfig): DesignCost {
  const reduction = part.category === "Orbital" ? 1 : designConfig.starbaseComponentCostFactor;
  return scale(unitCost(part, ctx, registry), quantity * reduction);
}

function group(counts: Map<string, number>, registry: TechRegistry, categories: Set<string>): Map<string, string[]> {
  const grouped = new Map<string, string[]>();
  for (const id of sortedIds(counts, registry)) {
    const part = registry.parts.get(id);
    if (!part) continue;
    categories.add(part.category);
    const list = grouped.get(part.category) ?? [];
    list.push(id);
    grouped.set(part.category, list);
  }
  return grouped;
}

function sumCategory(
  ids: string[],
  counts: Map<string, number>,
  registry: TechRegistry,
  ctx: DesignContext,
  designConfig: DesignConfig,
): DesignCost {
  let total = zero();
  for (const id of ids) {
    const part = registry.parts.get(id);
    if (!part) continue;
    total = addCost(total, componentCost(part, counts.get(id) ?? 0, ctx, registry, designConfig));
  }
  return total;
}

function sortedIds(counts: Map<string, number>, registry: TechRegistry): string[] {
  return [...counts.keys()].sort((left, right) => (registry.parts.get(left)?.name ?? left).localeCompare(registry.parts.get(right)?.name ?? right));
}

function finish(cost: DesignCost, factor: number): DesignCost {
  const scaled = scale(cost, factor);
  return {
    resources: Math.max(0, Math.ceil(scaled.resources)),
    ironium: Math.max(0, Math.ceil(scaled.ironium)),
    boranium: Math.max(0, Math.ceil(scaled.boranium)),
    germanium: Math.max(0, Math.ceil(scaled.germanium)),
  };
}

function zero(): DesignCost {
  return { resources: 0, ironium: 0, boranium: 0, germanium: 0 };
}

function addCost(left: DesignCost, right: DesignCost): DesignCost {
  return {
    resources: left.resources + right.resources,
    ironium: left.ironium + right.ironium,
    boranium: left.boranium + right.boranium,
    germanium: left.germanium + right.germanium,
  };
}

function subCost(left: DesignCost, right: DesignCost): DesignCost {
  return addCost(left, scale(right, -1));
}

function maxCost(left: DesignCost, right: DesignCost): DesignCost {
  return {
    resources: Math.max(left.resources, right.resources),
    ironium: Math.max(left.ironium, right.ironium),
    boranium: Math.max(left.boranium, right.boranium),
    germanium: Math.max(left.germanium, right.germanium),
  };
}
