import type { DesignContext, DesignMessage, ShipDesign } from "@jason-stars/contracts";
import { hullFitMessage, shipMaxWarp, slotAccepts, slotRefusal } from "../research/fitting.js";
import type { TechRegistry } from "../research/library.js";
import { isAvailable } from "./availability.js";
import type { DesignConfig } from "./config.js";
import { computeDesignSpec, libraryVersion, readFits } from "./spec.js";

export function validateDesignFull(
  design: ShipDesign,
  registry: TechRegistry,
  ctx: DesignContext,
  config: DesignConfig,
  options: {
    siblingNames?: readonly string[];
    limitReached?: boolean;
    locked?: boolean;
    currentLibraryVersion?: string;
  } = {},
): DesignMessage[] {
  const messages: DesignMessage[] = [];
  const hull = registry.hulls.get(design.hullId);
  const name = design.name.trim();
  if (name.length === 0) messages.push(error("E8", "Name is empty."));
  else if (name.length > config.nameMaxLength) messages.push(error("E8", "Name is too long."));
  else if ((options.siblingNames ?? []).some((other) => other.trim().toLowerCase() === name.toLowerCase())) {
    messages.push(error("E8", "Name is already used."));
  }
  if (options.limitReached) messages.push(error("E9", "Design limit reached."));
  if (options.locked) messages.push(error("E11", "This design is locked because ships exist."));
  if (!hull) {
    messages.push(error("E1", "Hull is not available."));
    return messages;
  }
  const hullAccess = isAvailable(hull, ctx, registry);
  if (!hullAccess.available) messages.push(error("E1", hullAccess.reason ?? "Hull is not available."));
  const seen = new Set<number>();
  for (const slot of design.slots) {
    if (seen.has(slot.slotIndex)) messages.push(error("E5", "Slot is listed twice."));
    seen.add(slot.slotIndex);
    const hullSlot = hull.slots[slot.slotIndex];
    if (!hullSlot) {
      messages.push(error("E5", "Quantity exceeds the slot."));
      continue;
    }
    if (slot.quantity < 0) messages.push(error("E5", "Quantity is negative."));
    if (slot.quantity > hullSlot.count) messages.push(error("E5", "Quantity exceeds the slot."));
    if (!slot.partId || slot.quantity <= 0) continue;
    const part = registry.parts.get(slot.partId);
    if (!part) {
      messages.push(error("E2", "Part is not available."));
      continue;
    }
    const access = isAvailable(part, ctx, registry);
    if (!access.available) messages.push(error("E2", access.reason ?? "Part is not available."));
    if (!slotAccepts(registry.slotTypes, hullSlot.type, part)) {
      messages.push(error("E3", slotRefusal(part, hullSlot.type)));
    }
    const fit = hullFitMessage(part, hull);
    if (fit) messages.push(error("E4", fit));
    if (part.stats.cloakUnarmedOnly === true && hull.slots.some((item) => acceptsWeapon(registry, item.type))) {
      messages.push(error("E10", "This cloak only fits an unarmed hull."));
    }
  }
  for (let index = 0; index < hull.slots.length; index += 1) {
    const hullSlot = hull.slots[index];
    if (!hullSlot?.required) continue;
    const filled = design.slots.find((slot) => slot.slotIndex === index && slot.partId && slot.quantity > 0);
    const quantity = filled?.quantity ?? 0;
    if (quantity < hullSlot.count) {
      messages.push(error("E6", `${hullSlot.type} slot needs ${hullSlot.count} (has ${quantity}).`));
    }
  }
  const fits = readFits(design, hull, registry);
  const travel = fits.filter((fit) => fit.part.engineRole === "travel").flatMap((fit) => Array.from({ length: fit.quantity }, () => fit.part));
  const starbase = hull.category === "StarbaseHull";
  if (hull.category === "ShipHull" && travel.length === 0) {
    messages.push(error("E7", "A ship needs at least one travel engine."));
  }
  if (!starbase) {
    for (let index = 0; index < hull.slots.length; index += 1) {
      const hullSlot = hull.slots[index];
      if (!hullSlot) continue;
      const filled = design.slots.find((slot) => slot.slotIndex === index && slot.partId && slot.quantity > 0);
      const quantity = filled?.quantity ?? 0;
      if (hullSlot.type === "Engine" && quantity !== hullSlot.count) {
        messages.push(error("E12", `Engine slot ${index + 1} must be full (${quantity} of ${hullSlot.count}).`));
      }
      if (hullSlot.type === "ManeuverEngine" && quantity > 0 && quantity < hullSlot.count) {
        messages.push(error("E13", `Maneuver engine slot must be empty or full (${quantity} of ${hullSlot.count}).`));
      }
    }
  }
  const warp = shipMaxWarp(travel);
  const speeds = new Set(travel.map((part) => numberStat(part.stats.maxSafeSpeed)));
  if (warp !== null && speeds.size > 1) messages.push(warning("W1", `slowest engine limits warp to ${warp}`));
  if (hullType(hull) === "CapitalShip" && fits.some((fit) => fit.part.stats.ramScoop === true)) {
    const battleEngine = fits.some(
      (fit) => fit.slotType === "ManeuverEngine" && fit.part.stats.ramScoop !== true && (fit.part.engineRole === "travel" || fit.part.engineRole === "maneuver"),
    );
    if (!battleEngine) {
      messages.push(error("E4", "A capital ship with a ram scoop needs a conventional engine in the battle slot."));
    }
  }
  if (hull.maneuverEngineSlot && !fits.some((fit) => fit.slotType === "ManeuverEngine")) {
    messages.push(warning("W2", "No maneuver engine: battle speed is the hull base."));
  }
  const spec = computeDesignSpec(design, registry, ctx, config);
  const mountedProtection = fits.some((fit) => fit.part.category === "Armor" || fit.part.category === "Shield");
  if (spec.hasWeapons && !mountedProtection) {
    messages.push(warning("W4", "Armed ship with no armor and no shields."));
  }
  const current = options.currentLibraryVersion ?? libraryVersion(registry);
  if (design.libraryVersion && design.libraryVersion !== current) {
    messages.push(warning("W5", "Recomputed with current part stats."));
  }
  return messages;
}

function acceptsWeapon(registry: TechRegistry, slotType: string): boolean {
  const accepted = registry.slotTypes[slotType] ?? [];
  return accepted.includes("Beam") || accepted.includes("Torpedo");
}

function hullType(hull: { document: unknown }): string {
  if (!hull.document || typeof hull.document !== "object") return "";
  const value = (hull.document as { hullType?: unknown }).hullType;
  return typeof value === "string" ? value : "";
}

function numberStat(value: unknown): number {
  return typeof value === "number" ? value : 0;
}

function error(code: DesignMessage["code"], message: string): DesignMessage {
  return { level: "error", code, message };
}

function warning(code: DesignMessage["code"], message: string): DesignMessage {
  return { level: "warning", code, message };
}

export function designValidity(messages: readonly DesignMessage[]): {
  valid: boolean;
  errors: DesignMessage[];
  warnings: DesignMessage[];
} {
  const errors = messages.filter((message) => message.level === "error");
  const warnings = messages.filter((message) => message.level === "warning");
  return { valid: errors.length === 0, errors, warnings };
}
