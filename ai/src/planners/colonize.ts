import type { FleetState, Waypoint } from "@jason-stars/contracts";
import { canReach, here, needsRefuel, orbitingOwn, refuelTrip } from "../policies/fuel.js";
import { travelWarp, warpForDistance } from "../policies/warp.js";
import { distance, isColonizer, nearestOwned, type SeenPlanet, type World } from "../state/world.js";
import type { StrategicPlan, TurnDraft } from "../types.js";

export function planColonize(world: World, plan: StrategicPlan, draft: TurnDraft): void {
  const settled = world.owned.length >= 3;
  const minHab = settled ? (plan.preset === "expansionist" ? Math.min(plan.minHab, 30) : plan.minHab) : 1;
  const known = world.seen.filter((planet) => openWorld(planet, minHab) && !draft.claimed.has(planet.id));
  const fallback = (!settled || plan.preset === "expansionist") && known.length === 0
    ? world.seen.filter((planet) => planet.hab !== null && !(planet.ownerKnown && planet.owner !== null) && !draft.claimed.has(planet.id))
    : [];
  const targets = (known.length > 0 ? known : fallback)
    .sort((left, right) => score(world, right, plan) - score(world, left, plan) || left.id.localeCompare(right.id));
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
    const target = targets.find((planet) => !draft.claimed.has(planet.id) && canReach(world, fleet, planet, false));
    if (!home) continue;
    if (!target) {
      if (orbitingOwn(world, fleet) && fleet.cargo.colonists <= 0) {
        draft.ops.push({ op: "setWaypoints", fleetId: fleet.id, waypoints: [loadColonists(home.id)] });
        draft.jobs[fleet.id] = "load";
      }
      continue;
    }
    const waypoints: Waypoint[] = [];
    if (fleet.orbiting === home.id && fleet.cargo.colonists <= 0) {
      waypoints.push(loadColonists(home.id));
    } else {
      waypoints.push(here(fleet));
    }
    waypoints.push({
      target: { kind: "planet", id: target.id },
      warp: warpForDistance(world, fleet, distance(world, fleet.x, fleet.y, target.x, target.y), true),
      task: { kind: "colonize" },
    });
    draft.ops.push({ op: "setWaypoints", fleetId: fleet.id, waypoints });
    draft.claimed.add(target.id);
    draft.jobs[fleet.id] = `colonize:${target.id}`;
  }
}

function loadColonists(planetId: string): Waypoint {
  return {
    target: { kind: "planet", id: planetId },
    warp: 0,
    task: {
      kind: "transport",
      ops: {
        ironium: { action: "none" },
        boranium: { action: "none" },
        germanium: { action: "none" },
        colonists: { action: "loadAll" },
        fuel: { action: "none" },
      },
    },
  };
}

function openWorld(planet: SeenPlanet, minHab: number): boolean {
  if (planet.ownerKnown && planet.owner !== null) return false;
  if (planet.hab !== null && planet.hab < minHab) return false;
  return planet.hab !== null;
}

function score(world: World, planet: SeenPlanet, plan: StrategicPlan): number {
  const home = nearestOwned(world, planet.x, planet.y);
  const dist = home ? distance(world, home.x, home.y, planet.x, planet.y) : 999;
  return (planet.hab ?? 0) * (plan.mission.colonize ?? 1) - dist * 0.15;
}

function busy(fleet: FleetState): boolean {
  return fleet.waypoints.length > 1 || fleet.heading !== null;
}
