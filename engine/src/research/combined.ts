import { roundHalfAway } from "../race/int.js";
import type { ResearchConfig } from "./config.js";
import { FIELDS, type Field } from "./fields.js";
import type { TechCost, TechPart } from "./library.js";
import { effectiveTechLevel } from "./turn.js";

type RequirementPart = Pick<TechPart, "techLevel" | "techByPRT" | "constituents">;
type GatePart = Pick<TechPart, "requiresLRT" | "bannedLRT" | "constituents">;

export function derivedCombination(part: Pick<TechPart, "combination">, constituents: readonly Pick<TechPart, "cost" | "mass">[]): {
  cost: TechCost;
  mass: number;
} {
  const premium = part.combination?.costPremium ?? 1.25;
  const sum: TechCost = { resources: 0, ironium: 0, boranium: 0, germanium: 0 };
  let mass = 0;
  for (const item of constituents) {
    sum.resources += item.cost.resources;
    sum.ironium += item.cost.ironium;
    sum.boranium += item.cost.boranium;
    sum.germanium += item.cost.germanium;
    mass += item.mass;
  }
  return {
    cost: {
      resources: Math.ceil(premium * sum.resources),
      ironium: Math.ceil(premium * sum.ironium),
      boranium: Math.ceil(premium * sum.boranium),
      germanium: Math.ceil(premium * sum.germanium),
    },
    mass,
  };
}

export function requirementLevels(
  part: RequirementPart,
  lookup: (id: string) => Pick<TechPart, "techLevel" | "techByPRT"> | undefined,
  prt: string,
): Record<Field, number> {
  const required = effectiveTechLevel(part, prt);
  for (const id of part.constituents) {
    const item = lookup(id);
    if (!item) continue;
    const levels = effectiveTechLevel(item, prt);
    for (const field of FIELDS) required[field] = Math.max(required[field] ?? 0, levels[field] ?? 0);
  }
  return required;
}

export function combinedTraitGates(part: GatePart, lookup: (id: string) => Pick<TechPart, "requiresLRT" | "bannedLRT"> | undefined): {
  requiresLRT: string[];
  bannedLRT: string[];
} {
  const requires = new Set(part.requiresLRT);
  const banned = new Set(part.bannedLRT);
  for (const id of part.constituents) {
    const item = lookup(id);
    if (!item) continue;
    for (const code of item.requiresLRT) requires.add(code);
    for (const code of item.bannedLRT) banned.add(code);
  }
  return { requiresLRT: [...requires], bannedLRT: [...banned] };
}

export function shipCloakPercent(parts: readonly Pick<TechPart, "stats">[], capPercent = 90): number {
  const sum = parts.reduce((total, part) => total + statNumber(part, "cloakPercent"), 0);
  return Math.min(capPercent, sum);
}

/** @deprecated Additive jammer. Designs use the multiplicative stack in engine/src/design/spec.ts. */
export function shipJammer(parts: readonly Pick<TechPart, "stats">[], cap = 0.95): number {
  const sum = parts.reduce((total, part) => total + statNumber(part, "torpedoJamming"), 0);
  return Math.min(cap, sum);
}

export function discountedCost(listPrice: number, miniaturizationLevel: number, config: ResearchConfig): number {
  const discount = Math.min(config.miniaturization.maxDiscount, config.miniaturization.discountPerLevel * miniaturizationLevel);
  return Math.max(0, roundHalfAway(listPrice * (1 - discount)));
}

function statNumber(part: Pick<TechPart, "stats">, key: string): number {
  const value = part.stats[key];
  return typeof value === "number" ? value : 0;
}
