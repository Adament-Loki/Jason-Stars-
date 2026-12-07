import type { DesignContext, DesignSlot, ShipDesign } from "@jason-stars/contracts";
import { hullFitMessage, slotAccepts } from "../research/fitting.js";
import type { TechPart, TechRegistry } from "../research/library.js";
import { isAvailable } from "./availability.js";
import type { DesignConfig } from "./config.js";
import { libraryVersion } from "./spec.js";

const SHIP_HULLS = ["scout", "colony-ship", "small-freighter"] as const;

export function starterDesigns(registry: TechRegistry, ctx: DesignContext, config: DesignConfig): ShipDesign[] {
  const stamp = libraryVersion(registry);
  const designs: ShipDesign[] = [];
  for (const hullId of SHIP_HULLS) {
    const design = starterFor(registry, ctx, config, hullId, stamp);
    if (design) designs.push(design);
  }
  if (ctx.prt === "HE") {
    const colony = starterFor(registry, ctx, config, "mini-colony-ship", stamp);
    if (colony) designs.push(colony);
  }
  const base = starterFor(registry, ctx, config, "space-station", stamp);
  if (base) designs.push({ ...base, name: "Starbase" });
  return designs;
}

function starterFor(
  registry: TechRegistry,
  ctx: DesignContext,
  config: DesignConfig,
  hullId: string,
  stamp: string,
): ShipDesign | null {
  const hull = registry.hulls.get(hullId);
  if (!hull || !isAvailable(hull, ctx, registry).available) return null;
  const kind = hull.category === "StarbaseHull" ? "starbase" : "ship";
  const slots: DesignSlot[] = [];
  for (let index = 0; index < hull.slots.length; index += 1) {
    const slot = hull.slots[index];
    if (!slot) continue;
    const fill = slot.required || slot.type === "Scanner" || (kind === "starbase" && (slot.type === "Weapon" || slot.type === "Shield"));
    if (!fill) continue;
    if (kind === "starbase" && slots.some((item) => hull.slots[item.slotIndex]?.type === slot.type)) continue;
    const part = pickPart(registry, hull, slot.type, ctx);
    if (!part) continue;
    const quantity = slot.required ? slot.count : 1;
    slots.push({ slotIndex: index, partId: part.id, quantity });
  }
  return {
    id: `starter-${hullId}`,
    empireId: "demo",
    kind,
    name: hull.name.slice(0, config.nameMaxLength),
    notes: "",
    hullId,
    imageIndex: 0,
    slots,
    version: 1,
    createdTurn: 0,
    libraryVersion: stamp,
    ownerKind: "own",
    obsolete: false,
  };
}

function pickPart(registry: TechRegistry, hull: TechPart, slotType: string, ctx: DesignContext): TechPart | null {
  if (slotType === "Engine") {
    const starting = registry.parts.get(registry.config.propulsion.startingEngineId);
    if (starting && fits(registry, hull, slotType, starting, ctx)) return starting;
  }
  let best: TechPart | null = null;
  let bestScore = -1;
  for (const part of registry.components.values()) {
    if (!fits(registry, hull, slotType, part, ctx)) continue;
    const score = scorePart(part, slotType);
    if (!best || score > bestScore || (score === bestScore && part.id < best.id)) {
      best = part;
      bestScore = score;
    }
  }
  return best;
}

function fits(registry: TechRegistry, hull: TechPart, slotType: string, part: TechPart, ctx: DesignContext): boolean {
  if (!slotAccepts(registry.slotTypes, slotType, part)) return false;
  if (hullFitMessage(part, hull)) return false;
  return isAvailable(part, ctx, registry).available;
}

function scorePart(part: TechPart, slotType: string): number {
  if (slotType === "Scanner") return stat(part, "scanRange") * 1000 + stat(part, "scanRangePen");
  if (slotType === "Weapon") return stat(part, "power") * 100 + stat(part, "range");
  if (slotType === "Shield") return stat(part, "shield");
  if (slotType === "Engine") return stat(part, "idealSpeed");
  return Object.values(part.techLevel).reduce((sum, level) => sum + level, 0);
}

function stat(part: TechPart, key: string): number {
  const value = part.stats[key];
  return typeof value === "number" ? value : 0;
}
