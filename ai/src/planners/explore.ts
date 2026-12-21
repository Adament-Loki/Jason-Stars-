import type { FleetState } from "@jason-stars/contracts";
import { canReach, here, nearestDock, needsRefuel, orbitingDock, orbitingOwn, remainingRange, refuelTrip } from "../policies/fuel.js";
import { warpForDistance } from "../policies/warp.js";
import { distance, hullOf, isColonizer, nearestOwned, specOf, type World } from "../state/world.js";
import type { StrategicPlan, TurnDraft } from "../types.js";

export function planExplore(world: World, plan: StrategicPlan, draft: TurnDraft): void {
  const pool = world.seen
    .filter((planet) => !planet.scanned && planet.hab === null)
    .sort((left, right) => nearest(world, left) - nearest(world, right) || left.id.localeCompare(right.id));
  const scouts = world.fleets.filter((fleet) => isScout(world, fleet));
  for (const fleet of scouts) {
    const dest = fleet.waypoints[fleet.waypoints.length - 1]?.target;
    if (dest?.kind === "planet") draft.claimed.add(`scout:${dest.id}`);
  }
  for (const fleet of scouts) {
    if (draft.jobs[fleet.id]) continue;
    const traveling = fleet.waypoints.length > 1 || fleet.heading !== null;
    if (traveling && finishingScan(world, fleet)) {
      draft.jobs[fleet.id] = "scan";
      continue;
    }
    if (shouldReturn(world, fleet) || fleet.fuel <= 0) {
      const dock = refuelTrip(world, fleet) ?? homeTrip(world, fleet);
      if (dock) {
        draft.ops.push({ op: "setWaypoints", fleetId: fleet.id, waypoints: dock });
        draft.jobs[fleet.id] = "refuel";
        continue;
      }
    }
    if (traveling && fleet.fuel > 0 && !needsRefuel(world, fleet)) continue;
    if (traveling) continue;
    const reachable = pool.filter((planet) => !draft.claimed.has(`scout:${planet.id}`) && canReach(world, fleet, planet, true));
    const nearby = reachable.filter((planet) => nearest(world, planet) <= 90);
    const target = plan.preset === "militarist"
      ? reachable.slice().sort((left, right) => nearest(world, right) - nearest(world, left) || left.id.localeCompare(right.id))[0]
      : plan.preset === "technologist"
        ? reachable.slice().sort((left, right) => distance(world, fleet.x, fleet.y, left.x, left.y) - distance(world, fleet.x, fleet.y, right.x, right.y) || left.id.localeCompare(right.id))[0]
        : nearby[0] ?? reachable
          .slice()
          .sort((left, right) => distance(world, fleet.x, fleet.y, left.x, left.y) - distance(world, fleet.x, fleet.y, right.x, right.y) || left.id.localeCompare(right.id))[0];
    if (!target) {
      const hops = pool.filter((planet) => !draft.claimed.has(`scout:${planet.id}`) && canReach(world, fleet, planet, false, plan.preset === "militarist" ? 0.85 : 0.95));
      const hop = plan.preset === "militarist"
        ? hops.slice().sort((left, right) => nearest(world, right) - nearest(world, left) || left.id.localeCompare(right.id))[0]
        : hops[0];
      if (hop) {
        draft.ops.push({
          op: "setWaypoints",
          fleetId: fleet.id,
          waypoints: [
            here(fleet),
            { target: { kind: "planet", id: hop.id }, warp: warpForDistance(world, fleet, distance(world, fleet.x, fleet.y, hop.x, hop.y), false), task: { kind: "none" } },
          ],
        });
        draft.claimed.add(`scout:${hop.id}`);
        draft.jobs[fleet.id] = `scan:${hop.id}`;
        continue;
      }
      if (!orbitingOwn(world, fleet)) {
        const dock = homeTrip(world, fleet);
        if (dock) {
          draft.ops.push({ op: "setWaypoints", fleetId: fleet.id, waypoints: dock });
          draft.jobs[fleet.id] = "return";
        }
      }
      continue;
    }
    draft.ops.push({
      op: "setWaypoints",
      fleetId: fleet.id,
      waypoints: [
        here(fleet),
        { target: { kind: "planet", id: target.id }, warp: warpForDistance(world, fleet, distance(world, fleet.x, fleet.y, target.x, target.y), false), task: { kind: "none" } },
      ],
    });
    draft.claimed.add(`scout:${target.id}`);
    draft.jobs[fleet.id] = `scan:${target.id}`;
  }
  void plan;
}

function finishingScan(world: World, fleet: FleetState): boolean {
  const dest = fleet.waypoints[fleet.waypoints.length - 1]?.target;
  if (dest?.kind !== "planet" || fleet.fuel <= 0 || fleet.waypoints.length <= 1) return false;
  return world.seen.some((planet) => planet.id === dest.id);
}

function shouldReturn(world: World, fleet: FleetState): boolean {
  if (orbitingDock(world, fleet)) return needsRefuel(world, fleet);
  const home = nearestDock(world, fleet.x, fleet.y);
  const homeDist = home ? distance(world, fleet.x, fleet.y, home.x, home.y) : 0;
  return needsRefuel(world, fleet) || remainingRange(world, fleet) < homeDist * 1.25 + 40;
}

function homeTrip(world: World, fleet: FleetState) {
  const home = nearestDock(world, fleet.x, fleet.y);
  if (!home) return null;
  if (fleet.orbiting === home.id) return [{ ...here(fleet), task: { kind: "none" as const } }];
  return [
    here(fleet),
    { target: { kind: "planet" as const, id: home.id }, warp: warpForDistance(world, fleet, distance(world, fleet.x, fleet.y, home.x, home.y), false), task: { kind: "none" as const } },
  ];
}

function isScout(world: World, fleet: FleetState): boolean {
  if (isColonizer(world, fleet)) return false;
  if (hullOf(world, fleet) === "scout") return true;
  return fleet.tokens.some((token) => {
    const design = world.designs.find((item) => item.id === token.designId);
    return design ? specOf(world, design).scanRange > 0 : false;
  });
}

function nearest(world: World, planet: { x: number; y: number }): number {
  const home = nearestOwned(world, planet.x, planet.y);
  return home ? distance(world, home.x, home.y, planet.x, planet.y) : 9999;
}

export function idleScout(fleet: FleetState): boolean {
  return fleet.waypoints.length <= 1 && fleet.heading === null;
}
