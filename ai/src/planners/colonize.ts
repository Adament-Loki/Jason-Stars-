import type { FleetState, Waypoint } from "@jason-stars/contracts";
import { here, needsRefuel, orbitingOwn, refuelTrip } from "../policies/fuel.js";
import { warpForDistance } from "../policies/warp.js";
import { distance, isColonizer, nearestOwned, specOf, type SeenPlanet, type World } from "../state/world.js";
import { artifactBonus } from "./events.js";
import type { StrategicPlan, TurnDraft } from "../types.js";

export function planColonize(world: World, plan: StrategicPlan, draft: TurnDraft): void {
  const settled = world.owned.length >= (plan.preset === "militarist" ? 5 : plan.preset === "technologist" ? 5 : 3);
  const minHab = plan.preset === "technologist"
    ? (world.owned.length < 3 ? 1 : 45)
    : settled ? (plan.preset === "expansionist" ? Math.min(plan.minHab, 30) : plan.preset === "militarist" ? 20 : plan.minHab) : 1;
  const known = world.seen.filter((planet) => openWorld(planet, minHab) && (planet.hab ?? 0) >= 1 && !draft.claimed.has(planet.id) && !draft.claimed.has(`warn:${planet.id}`));
  const fallback = (world.owned.length < 3 || plan.preset === "expansionist") && known.length === 0
    ? world.seen.filter((planet) => planet.hab !== null && !(planet.ownerKnown && planet.owner !== null) && !draft.claimed.has(planet.id))
    : [];
  const targets = (known.length > 0 ? known : fallback)
    .sort((left, right) => plan.preset === "technologist"
      ? (right.hab ?? 0) - (left.hab ?? 0) || left.id.localeCompare(right.id)
      : score(world, right, plan) - score(world, left, plan) || left.id.localeCompare(right.id));
  for (const fleet of world.fleets) {
    if (!isColonizer(world, fleet)) continue;
    if (busy(fleet)) continue;
    const dock = refuelTrip(world, fleet);
    if (dock && needsRefuel(world, fleet) && !orbitingOwn(world, fleet)) {
      draft.ops.push({ op: "setWaypoints", fleetId: fleet.id, waypoints: dock });
      draft.jobs[fleet.id] = "refuel";
      continue;
    }
    if (fleet.cargo.colonists > 0 && fleet.orbiting) {
      const herePlanet = world.seen.find((planet) => planet.id === fleet.orbiting);
      if (herePlanet && openWorld(herePlanet, minHab)) {
        draft.ops.push({ op: "setWaypoints", fleetId: fleet.id, waypoints: [{ ...here(fleet), task: { kind: "colonize" } }] });
        draft.claimed.add(herePlanet.id);
        draft.jobs[fleet.id] = `colonize:${herePlanet.id}`;
        continue;
      }
    }
    const home = fleet.orbiting ? world.owned.find((planet) => planet.id === fleet.orbiting) : nearestOwned(world, fleet.x, fleet.y);
    const target = targets.find((planet) => !draft.claimed.has(planet.id) && colonyCanReach(world, fleet, planet));
    if (!home) continue;
    if (!target) {
      if (orbitingOwn(world, fleet) && fleet.cargo.colonists > 0) {
        draft.ops.push({ op: "setWaypoints", fleetId: fleet.id, waypoints: [unloadColonists(home.id)] });
        draft.jobs[fleet.id] = "unload";
      }
      continue;
    }
    const trip = distance(world, fleet.x, fleet.y, target.x, target.y);
    const partial = colonistsForTrip(world, fleet, trip);
    if (fleet.cargo.colonists > 0 && trip > colonyRange(world, fleet, fleet.cargo.colonists) * 0.92) {
      if (fleet.orbiting === home.id) {
        draft.ops.push({ op: "setWaypoints", fleetId: fleet.id, waypoints: [unloadColonists(home.id)] });
        draft.jobs[fleet.id] = "unload";
      } else {
        draft.ops.push({
          op: "setWaypoints",
          fleetId: fleet.id,
          waypoints: [
            here(fleet),
            { target: { kind: "planet", id: home.id }, warp: warpForDistance(world, fleet, distance(world, fleet.x, fleet.y, home.x, home.y), true), task: { kind: "none" } },
          ],
        });
        draft.jobs[fleet.id] = "return";
      }
      continue;
    }
    const waypoints: Waypoint[] = [];
    if (fleet.orbiting === home.id && fleet.cargo.colonists <= 0) {
      waypoints.push(loadColonists(home.id, partial));
    } else {
      waypoints.push(here(fleet));
    }
    waypoints.push({
      target: { kind: "planet", id: target.id },
      warp: warpForDistance(world, fleet, trip, true),
      task: { kind: "colonize" },
    });
    draft.ops.push({ op: "setWaypoints", fleetId: fleet.id, waypoints });
    draft.claimed.add(target.id);
    draft.jobs[fleet.id] = `colonize:${target.id}`;
  }
}

function unloadColonists(planetId: string): Waypoint {
  return {
    target: { kind: "planet", id: planetId },
    warp: 0,
    task: {
      kind: "transport",
      ops: {
        ironium: { action: "none" },
        boranium: { action: "none" },
        germanium: { action: "none" },
        colonists: { action: "unloadAll" },
        fuel: { action: "none" },
      },
    },
  };
}

function loadColonists(planetId: string, amount?: number): Waypoint {
  return {
    target: { kind: "planet", id: planetId },
    warp: 0,
    task: {
      kind: "transport",
      ops: {
        ironium: { action: "none" },
        boranium: { action: "none" },
        germanium: { action: "none" },
        colonists: amount && amount > 0 ? { action: "loadAmount", amount } : { action: "loadAll" },
        fuel: { action: "none" },
      },
    },
  };
}

function colonySpec(world: World, fleet: FleetState) {
  const design = world.designs.find((item) => item.id === fleet.tokens[0]?.designId);
  return design ? specOf(world, design) : null;
}

function loadedRange(world: World, fleet: FleetState, colonists: number): number {
  const spec = colonySpec(world, fleet);
  if (!spec) return 0;
  if (spec.fuelCapacity <= 0 || spec.fuelGeneration > 0 || spec.rangeEmpty === null) return 9999;
  let empty = 0;
  let full = 0;
  for (const row of spec.ranges) {
    if (row.warp < 1 || row.warp > 6) continue;
    empty = Math.max(empty, row.empty ?? 0);
    full = Math.max(full, row.full ?? 0);
  }
  if (empty <= 0) empty = spec.rangeEmpty ?? 0;
  if (full <= 0) full = empty;
  const capacity = Math.max(1, spec.cargo * 100);
  const fraction = Math.min(1, colonists / capacity);
  return empty - (empty - full) * fraction;
}

function colonyRange(world: World, fleet: FleetState, colonists: number): number {
  const spec = colonySpec(world, fleet);
  const tanks = spec && spec.fuelCapacity > 0 ? fleet.fuel / spec.fuelCapacity : 1;
  return loadedRange(world, fleet, colonists) * Math.max(0, Math.min(1, tanks));
}

function colonyCanReach(world: World, fleet: FleetState, dest: { x: number; y: number }): boolean {
  const trip = distance(world, fleet.x, fleet.y, dest.x, dest.y);
  const aboard = fleet.cargo.colonists > 0 ? fleet.cargo.colonists : 100;
  return trip <= colonyRange(world, fleet, aboard) * 0.92 || trip <= colonyRange(world, fleet, 100) * 0.92;
}

function colonistsForTrip(world: World, fleet: FleetState, trip: number): number | undefined {
  const spec = colonySpec(world, fleet);
  if (!spec) return undefined;
  const capacity = Math.max(100, spec.cargo * 100);
  if (trip <= colonyRange(world, fleet, capacity) * 0.92) return undefined;
  let best = 100;
  for (let colonists = capacity; colonists >= 100; colonists -= 100) {
    if (trip <= colonyRange(world, fleet, colonists) * 0.92) {
      best = colonists;
      break;
    }
  }
  return best;
}

function openWorld(planet: SeenPlanet, minHab: number): boolean {
  if (planet.ownerKnown && planet.owner !== null) return false;
  if (planet.hab !== null && planet.hab < minHab) return false;
  return planet.hab !== null;
}

function score(world: World, planet: SeenPlanet, plan: StrategicPlan): number {
  const home = nearestOwned(world, planet.x, planet.y);
  const dist = home ? distance(world, home.x, home.y, planet.x, planet.y) : 999;
  const hot = world.view.messages.some((message) => (message.type === "mineralDiscovery" || message.type === "asteroidImpact") && message.payload.planetId === planet.id) ? 8 : 0;
  return (planet.hab ?? 0) * (plan.mission.colonize ?? 1) - dist * 0.15 + artifactBonus(plan) + hot;
}

function busy(fleet: FleetState): boolean {
  return fleet.waypoints.length > 1 || fleet.heading !== null;
}
