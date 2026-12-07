import type { DesignContext, DesignCost } from "@jason-stars/contracts";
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
    add(raw, scale(listCost(fit.part, registry), factor * fit.quantity * sb));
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
