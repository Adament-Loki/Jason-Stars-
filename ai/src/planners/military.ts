import type { Waypoint } from "@jason-stars/contracts";
import { canReach, here } from "../policies/fuel.js";
import { warpForDistance } from "../policies/warp.js";
import { distance, isArmed, isBomber, isColonizer, nearestOwned, type World } from "../state/world.js";
import type { StrategicPlan, TurnDraft } from "../types.js";

export function planMilitary(world: World, plan: StrategicPlan, draft: TurnDraft): void {
  const aggressive = plan.preset === "militarist" || (plan.objective.attack ?? 0) >= 1.4;
  if (!aggressive) return;
  const enemies = world.seen
    .filter((planet) => planet.ownerKnown && planet.owner !== null && planet.owner !== world.me)
    .sort((left, right) => nearest(world, left) - nearest(world, right) || left.id.localeCompare(right.id));
  if (enemies.length === 0) return;
  for (const fleet of world.fleets) {
    if (isColonizer(world, fleet)) continue;
    if (fleet.waypoints.length > 1 || fleet.heading) continue;
    if (!isBomber(world, fleet) && !isArmed(world, fleet)) continue;
    const target = enemies.find((planet) => !draft.claimed.has(`war:${planet.id}`) && canReach(world, fleet, planet, false)) ?? enemies.find((planet) => canReach(world, fleet, planet, false));
    if (!target) continue;
    const waypoints: Waypoint[] = [
      here(fleet),
      { target: { kind: "planet", id: target.id }, warp: warpForDistance(world, fleet, distance(world, fleet.x, fleet.y, target.x, target.y), false), task: { kind: "none" } },
    ];
    draft.ops.push({ op: "setWaypoints", fleetId: fleet.id, waypoints });
    draft.claimed.add(`war:${target.id}`);
    draft.jobs[fleet.id] = `attack:${target.id}`;
  }
  invade(world, draft, enemies);
}

function invade(world: World, draft: TurnDraft, enemies: World["seen"]): void {
  const target = enemies[0];
  if (!target) return;
  for (const fleet of world.fleets) {
    if (!isColonizer(world, fleet)) continue;
    if (draft.jobs[fleet.id]?.startsWith("colonize:")) continue;
    if (fleet.waypoints.length > 1 || fleet.heading) continue;
    if (!canReach(world, fleet, target, false)) continue;
    const home = fleet.orbiting ? world.owned.find((planet) => planet.id === fleet.orbiting) : nearestOwned(world, fleet.x, fleet.y);
    if (!home) continue;
    const waypoints: Waypoint[] = [];
    if (fleet.cargo.colonists <= 0 && fleet.orbiting === home.id) {
      waypoints.push({
        target: { kind: "planet", id: home.id },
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
      });
    } else {
      waypoints.push(here(fleet));
    }
    waypoints.push({
      target: { kind: "planet", id: target.id },
      warp: warpForDistance(world, fleet, distance(world, fleet.x, fleet.y, target.x, target.y), true),
      task: { kind: "colonize" },
    });
    draft.ops.push({ op: "setWaypoints", fleetId: fleet.id, waypoints });
    draft.jobs[fleet.id] = `invade:${target.id}`;
    return;
  }
}

function nearest(world: World, planet: { x: number; y: number }): number {
  const home = nearestOwned(world, planet.x, planet.y);
  return home ? distance(world, home.x, home.y, planet.x, planet.y) : 9999;
}
