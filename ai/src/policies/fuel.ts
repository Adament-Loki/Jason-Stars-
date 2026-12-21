import type { FleetState, Waypoint } from "@jason-stars/contracts";
import { distance, nearestOwned, specOf, type OwnPlanet, type World } from "../state/world.js";
import { travelWarp, warpForDistance } from "./warp.js";

export function fuelCapacity(world: World, fleet: FleetState): number {
  return fleet.tokens.reduce((sum, token) => {
    const design = world.designs.find((item) => item.id === token.designId);
    return sum + (design ? specOf(world, design).fuelCapacity * token.quantity : 0);
  }, 0);
}

export function remainingRange(world: World, fleet: FleetState): number {
  const capacity = fuelCapacity(world, fleet);
  if (capacity <= 0) return 9999;
  let range = Number.POSITIVE_INFINITY;
  for (const token of fleet.tokens) {
    const design = world.designs.find((item) => item.id === token.designId);
    if (!design) continue;
    const spec = specOf(world, design);
    if (spec.fuelCapacity <= 0) continue;
    const warp = travelWarp(world, fleet);
    const row = spec.ranges.find((item) => item.warp === warp);
    const empty = row?.empty ?? spec.rangeEmpty;
    if (empty === null || empty <= 0) continue;
    range = Math.min(range, empty * (fleet.fuel / Math.max(1, spec.fuelCapacity)));
  }
  return Number.isFinite(range) ? range : 9999;
}

export function orbitingOwn(world: World, fleet: FleetState): boolean {
  return fleet.orbiting !== null && world.owned.some((planet) => planet.id === fleet.orbiting);
}

export function orbitingDock(world: World, fleet: FleetState): boolean {
  return fleet.orbiting !== null && world.owned.some((planet) => planet.id === fleet.orbiting && planet.starbase);
}

export function nearestDock(world: World, x: number, y: number): OwnPlanet | undefined {
  let best: OwnPlanet | undefined;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const planet of world.owned) {
    if (!planet.starbase) continue;
    const dist = distance(world, x, y, planet.x, planet.y);
    if (dist < bestDist) {
      best = planet;
      bestDist = dist;
    }
  }
  return best ?? nearestOwned(world, x, y);
}

export function needsRefuel(world: World, fleet: FleetState): boolean {
  const capacity = fuelCapacity(world, fleet);
  if (capacity <= 0) return false;
  if (orbitingDock(world, fleet)) return fleet.fuel < capacity * 0.9;
  if (fleet.fuel <= 0) return true;
  return fleet.fuel < capacity * 0.3 || remainingRange(world, fleet) < 56;
}

export function canReach(world: World, fleet: FleetState, dest: { x: number; y: number }, roundTrip: boolean, margin = 0.95): boolean {
  const outbound = distance(world, fleet.x, fleet.y, dest.x, dest.y);
  if (!roundTrip) return outbound <= remainingRange(world, fleet) * margin;
  const home = nearestDock(world, dest.x, dest.y);
  const back = home ? distance(world, dest.x, dest.y, home.x, home.y) : outbound;
  return outbound + back <= remainingRange(world, fleet) * 0.9;
}

export function refuelTrip(world: World, fleet: FleetState): Waypoint[] | null {
  if (!needsRefuel(world, fleet) && fleet.fuel > 0) return null;
  if (orbitingDock(world, fleet)) return [{ ...here(fleet), task: { kind: "none" } }];
  const home = nearestDock(world, fleet.x, fleet.y);
  if (!home) return null;
  return [
    here(fleet),
    { target: { kind: "planet", id: home.id }, warp: warpForDistance(world, fleet, distance(world, fleet.x, fleet.y, home.x, home.y), false), task: { kind: "none" } },
  ];
}

export function retreatIfDry(world: World, fleet: FleetState): Waypoint[] | null {
  if (fleet.fuel > 0 || fleet.orbiting) return null;
  return refuelTrip(world, fleet);
}

export function fuelSafe(world: World, fleet: FleetState, dest: { x: number; y: number }): boolean {
  return canReach(world, fleet, dest, true);
}

export function here(fleet: FleetState): Waypoint {
  return {
    target: fleet.orbiting ? { kind: "planet", id: fleet.orbiting } : { kind: "space", x: fleet.x, y: fleet.y },
    warp: 0,
    task: { kind: "none" },
  };
}
