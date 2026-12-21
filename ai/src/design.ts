import type { DesignContext, DesignSlot, ShipDesign } from "@jason-stars/contracts";
import {
  designValidity,
  isAvailable,
  libraryVersion,
  NEUTRAL_MODIFIERS,
  resolveModifiers,
  validateDesignFull,
} from "@jason-stars/engine/design";
import { hullFitMessage, slotAccepts } from "@jason-stars/engine/research";
import type { TechPart } from "@jason-stars/engine/research";
import { specOf, type World } from "./state/world.js";

export function designContextOf(world: World): DesignContext {
  const base: DesignContext = {
    techLevels: { ...world.view.me.research.level },
    prt: world.prt,
    lrts: [...world.lrts],
    ownedMtParts: [],
    raceModifiers: { ...NEUTRAL_MODIFIERS },
  };
  return { ...base, raceModifiers: resolveModifiers(base, world.rules.designConfig.raceModifiers) };
}

export function synthesize(world: World, hullId: string, name: string, prefer: "bomb" | "weapon" | "scan" | "colony"): ShipDesign | null {
  const hull = world.rules.registry.hulls.get(hullId);
  if (!hull) return null;
  const ctx = designContextOf(world);
  if (!isAvailable(hull, ctx, world.rules.registry).available) return null;
  const slots: DesignSlot[] = [];
  for (let index = 0; index < hull.slots.length; index += 1) {
    const slot = hull.slots[index];
    if (!slot) continue;
    const wanted = slot.required
      || slot.type === "Engine"
      || (prefer === "bomb" && slot.type === "Bomb")
      || (prefer === "weapon" && slot.type === "Weapon")
      || (prefer === "scan" && (slot.type === "Scanner" || slot.type === "General" || slot.type === "Mechanical"))
      || (prefer === "colony" && slot.type === "Mechanical");
    if (!wanted) continue;
    const part = pickPart(world, hull, slot.type, ctx, prefer);
    if (!part) {
      if (slot.required) return null;
      continue;
    }
    slots.push({ slotIndex: index, partId: part.id, quantity: slot.required || slot.type === "Engine" ? slot.count : Math.min(slot.count, prefer === "bomb" ? slot.count : 1) });
  }
  const design: ShipDesign = {
    id: "tmp:synth",
    empireId: String(world.me),
    kind: hull.category === "StarbaseHull" ? "starbase" : "ship",
    name: name.slice(0, world.rules.designConfig.nameMaxLength),
    notes: "",
    hullId,
    imageIndex: 0,
    slots,
    version: 1,
    createdTurn: world.view.year,
    libraryVersion: libraryVersion(world.rules.registry),
    ownerKind: "own",
    obsolete: false,
  };
  const messages = validateDesignFull(design, world.rules.registry, ctx, world.rules.designConfig, {
    siblingNames: world.designs.map((item) => item.name),
  });
  return designValidity(messages).valid ? design : null;
}

function pickPart(
  world: World,
  hull: TechPart,
  slotType: string,
  ctx: DesignContext,
  prefer: "bomb" | "weapon" | "scan" | "colony",
): TechPart | null {
  if (prefer === "colony" && slotType === "Mechanical") {
    const module = world.rules.registry.parts.get("colonization-module");
    if (module && fits(world, hull, slotType, module, ctx)) return module;
  }
  if (prefer === "scan" && (slotType === "General" || slotType === "Mechanical")) {
    const tank = world.rules.registry.parts.get("fuel-tank");
    if (tank && fits(world, hull, slotType, tank, ctx)) return tank;
  }
  let best: TechPart | null = null;
  let bestScore = -1;
  for (const part of world.rules.registry.components.values()) {
    if (!fits(world, hull, slotType, part, ctx)) continue;
    const score = scorePart(part, slotType);
    if (!best || score > bestScore || (score === bestScore && part.id < best.id)) {
      best = part;
      bestScore = score;
    }
  }
  return best;
}

function fits(world: World, hull: TechPart, slotType: string, part: TechPart, ctx: DesignContext): boolean {
  if (!slotAccepts(world.rules.registry.slotTypes, slotType, part)) return false;
  if (hullFitMessage(part, hull)) return false;
  return isAvailable(part, ctx, world.rules.registry).available;
}

function scorePart(part: TechPart, slotType: string): number {
  if (slotType === "Bomb") return numberStat(part, "killRate") * 100;
  if (slotType === "Weapon") return numberStat(part, "power") * 100 + numberStat(part, "range");
  if (slotType === "Scanner") return numberStat(part, "scanRange") * 1000;
  if (slotType === "Engine") return numberStat(part, "idealSpeed");
  return Object.values(part.techLevel).reduce((sum, level) => sum + level, 0);
}

function numberStat(part: TechPart, key: string): number {
  const value = part.stats[key];
  return typeof value === "number" ? value : 0;
}

export function existingHull(world: World, hullId: string): ShipDesign | undefined {
  const matches = world.designs.filter((design) => design.hullId === hullId && design.kind === "ship" && !design.obsolete);
  if (matches.length === 0) return undefined;
  return matches.slice().sort((left, right) => designRange(world, right) - designRange(world, left) || left.id.localeCompare(right.id))[0];
}

function designRange(world: World, design: ShipDesign): number {
  try {
    return specOf(world, design).rangeEmpty ?? 0;
  } catch {
    return 0;
  }
}

export function shipSlotsFree(world: World): boolean {
  return world.view.me.designSlots.ship[0] < world.view.me.designSlots.ship[1];
}

export function designIsLegal(world: World, design: ShipDesign): boolean {
  const messages = validateDesignFull(design, world.rules.registry, designContextOf(world), world.rules.designConfig, {
    siblingNames: world.designs.filter((item) => item.id !== design.id).map((item) => item.name),
  });
  return designValidity(messages).valid;
}

export function legalStarbase(world: World): ShipDesign | undefined {
  return world.designs.find((design) => design.kind === "starbase" && !design.obsolete && designIsLegal(world, design));
}
