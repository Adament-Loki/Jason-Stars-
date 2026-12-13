import type { DesignContext, RaceDesignModifiers } from "@jason-stars/contracts";
import { raceCodes } from "../research/tree.js";
import { partAvailability } from "../research/tree.js";
import type { TechPart, TechRegistry } from "../research/library.js";

export const NEUTRAL_MODIFIERS: RaceDesignModifiers = {
  armorFactor: 1,
  shieldFactor: 1,
  builtInCloakUnits: 0,
  starbaseCostFactor: 1,
  fuelEfficiency: 1,
  scanRangeFactor: 1,
};

export function resolveModifiers(ctx: DesignContext, table: Readonly<Record<string, unknown>>): RaceDesignModifiers {
  const modifiers = { ...NEUTRAL_MODIFIERS, ...ctx.raceModifiers };
  for (const code of ctx.lrts) {
    const row = table[code];
    if (!row || typeof row !== "object" || Array.isArray(row)) continue;
    const source = row as Record<string, unknown>;
    for (const key of Object.keys(NEUTRAL_MODIFIERS) as (keyof RaceDesignModifiers)[]) {
      const value = source[key];
      if (typeof value !== "number") continue;
      modifiers[key] = key === "builtInCloakUnits" ? modifiers[key] + value : modifiers[key] * value;
    }
  }
  return modifiers;
}

export function isAvailable(
  part: TechPart,
  ctx: DesignContext,
  registry: TechRegistry,
): { available: boolean; missing: Record<string, number>; reason: string | null } {
  if (ctx.unlockHulls === true && (part.category === "ShipHull" || part.category === "StarbaseHull")) {
    return { available: true, missing: {}, reason: null };
  }
  const access = partAvailability(part, {
    prt: ctx.prt,
    codes: raceCodes(ctx.lrts, registry.traitMap),
    levels: ctx.techLevels,
    config: registry.config,
    lookup: (id) => registry.parts.get(id),
    held: new Set(ctx.ownedMtParts),
    ignoreTech: ctx.ignoreTech === true,
    ignoreTraits: ctx.ignoreTraits === true,
  });
  if (ctx.ignoreTech === true && !access.available && access.reason === "Mystery Trader only") {
    return { available: true, missing: access.missing, reason: null };
  }
  return access;
}
