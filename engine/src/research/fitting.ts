import type { ResearchConfig } from "./config.js";
import type { TechPart } from "./library.js";

export type DesignMessage = { level: "error" | "warning"; message: string };
export type Mount = { part: TechPart; slotType: string };

export function slotAccepts(
  slotTypes: Readonly<Record<string, readonly string[]>>,
  slotType: string,
  part: TechPart,
): boolean {
  if (!part.slotType) return false;
  if (!(slotTypes[slotType] ?? []).includes(part.slotType)) return false;
  if (part.engineRole === "maneuver") return slotType === "ManeuverEngine";
  if (part.engineRole === "travel") {
    if (slotType === "Engine") return true;
    return slotType === "ManeuverEngine" && part.stats.ramScoop !== true;
  }
  return slotType !== "Engine" && slotType !== "ManeuverEngine";
}

export function hullFitMessage(part: TechPart, hull: TechPart): string | null {
  if (part.allowedHulls.length > 0 && !part.allowedHulls.includes(hull.id)) {
    return `${part.name} only fits ${part.allowedHulls.join(", ")}.`;
  }
  if (part.bannedHulls.includes(hull.id)) return `${part.name} cannot be mounted on ${hull.name}.`;
  if (hull.category === "StarbaseHull") return null;
  const rank = hull.sizeRank ?? 0;
  if (part.minHullSizeRank !== null && rank < part.minHullSizeRank) {
    return `${part.name} needs a hull of size rank ${part.minHullSizeRank} or larger.`;
  }
  if (part.maxHullSizeRank !== null && rank > part.maxHullSizeRank) {
    return `${part.name} fits hulls of size rank ${part.maxHullSizeRank} or smaller.`;
  }
  return null;
}

export function shipMaxWarp(travelEngines: readonly TechPart[]): number | null {
  const speeds = travelEngines.map((part) => statNumber(part, "maxSafeSpeed")).filter((value) => value > 0);
  if (speeds.length === 0) return null;
  return Math.min(...speeds);
}

export function fleetMaxWarp(shipWarps: readonly number[]): number | null {
  if (shipWarps.length === 0) return null;
  return Math.min(...shipWarps);
}

export function fuelMg(options: {
  shipMassKT: number;
  warp: number;
  travelEngines: readonly TechPart[];
  distanceLy: number;
  config: ResearchConfig;
}): number {
  const { travelEngines, warp } = options;
  if (travelEngines.length === 0 || warp <= 0) return 0;
  if (travelEngines.every((part) => warp <= statNumber(part, "freeSpeed"))) return 0;
  const coefficient = Math.max(...travelEngines.map((part) => fuelCoefficient(part, warp)));
  const { coefficientScale, distanceScale } = options.config.fuel;
  if (coefficientScale <= 0 || distanceScale <= 0) return 0;
  return Math.ceil((options.shipMassKT * (coefficient / coefficientScale) * options.distanceLy) / distanceScale);
}

export function battleSpeed(hull: TechPart, mounted: readonly TechPart[], config: ResearchConfig): number {
  const bonus = mounted
    .filter((part) => part.engineRole !== "travel")
    .reduce((sum, part) => sum + statNumber(part, "battleSpeedBonus"), 0);
  const raw = statNumber(hull, "battleSpeedBase") + bonus;
  return Math.min(config.battleSpeed.max, Math.max(config.battleSpeed.min, raw));
}

export function initiative(hull: TechPart, mounted: readonly TechPart[]): number {
  return statNumber(hull, "initiative") + mounted.reduce((sum, part) => sum + statNumber(part, "initiativeBonus"), 0);
}

export function validateDesign(
  hull: TechPart,
  mounts: readonly Mount[],
  slotTypes: Readonly<Record<string, readonly string[]>>,
): DesignMessage[] {
  const messages: DesignMessage[] = [];
  const capacity = new Map<string, number>();
  for (const slot of hull.slots) capacity.set(slot.type, (capacity.get(slot.type) ?? 0) + slot.count);
  const used = new Map<string, number>();
  for (const mount of mounts) {
    used.set(mount.slotType, (used.get(mount.slotType) ?? 0) + 1);
    if (!slotAccepts(slotTypes, mount.slotType, mount.part)) {
      messages.push({
        level: "error",
        message: slotRefusal(mount.part, mount.slotType),
      });
    }
    const hullMessage = hullFitMessage(mount.part, hull);
    if (hullMessage) messages.push({ level: "error", message: hullMessage });
  }
  for (const [slotType, count] of used) {
    if (count > (capacity.get(slotType) ?? 0)) {
      messages.push({ level: "error", message: `${hull.name} does not have enough ${slotType} slots.` });
    }
  }
  const travel = mounts.filter((mount) => mount.part.engineRole === "travel").map((mount) => mount.part);
  if (hull.category === "ShipHull" && travel.length === 0) {
    messages.push({ level: "error", message: "A ship needs at least one travel engine." });
  }
  const warp = shipMaxWarp(travel);
  const speeds = new Set(travel.map((part) => statNumber(part, "maxSafeSpeed")));
  if (warp !== null && speeds.size > 1) {
    messages.push({ level: "warning", message: `slowest engine limits warp to ${warp}` });
  }
  return messages;
}

export function slotRefusal(part: TechPart, slotType: string): string {
  if (part.engineRole === "maneuver" && slotType !== "ManeuverEngine") {
    return "A maneuver engine cannot be placed in an Engine slot.";
  }
  if (part.engineRole === "travel" && slotType === "ManeuverEngine") {
    if (part.stats.ramScoop === true) return "A ram scoop cannot be placed in a battle engine slot.";
    return "A travel engine cannot be placed in a ManeuverEngine slot.";
  }
  return `${part.name} does not fit a ${slotType} slot.`;
}

function fuelCoefficient(part: TechPart, warp: number): number {
  const usage = part.stats.fuelUsage;
  if (!Array.isArray(usage)) return 0;
  const value = usage[warp];
  return typeof value === "number" ? value : 0;
}

function statNumber(part: TechPart, key: string): number {
  const value = part.stats[key];
  return typeof value === "number" ? value : 0;
}
