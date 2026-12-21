import type { Waypoint } from "@jason-stars/contracts";
import { canReach, here } from "../policies/fuel.js";
import { chooseRoute } from "../policies/route.js";
import { warpForDistance } from "../policies/warp.js";
import { isFriendly, isTeammate } from "../relations.js";
import { distance, isArmed, isBomber, isColonizer, nearestOwned, type World } from "../state/world.js";
import { tactics } from "../tactics.js";
import { note } from "../trace.js";
import type { StrategicPlan, TurnDraft } from "../types.js";
import { fightHere, oddsFavor } from "./combat.js";

export function planMilitary(world: World, plan: StrategicPlan, draft: TurnDraft): void {
  const aggressive = plan.preset === "militarist" || (plan.objective.attack ?? 0) >= 1.4;
  const enemies = world.seen
    .filter((planet) => planet.ownerKnown && planet.owner !== null && !isFriendly(world, planet.owner) && !isTeammate(world, planet.owner))
    .sort((left, right) => nearest(world, left) - nearest(world, right) || left.id.localeCompare(right.id));
  if (enemies.length === 0) return;
  if (!aggressive && !oddsFavor(world, plan, world.designs.filter((design) => design.kind === "ship").slice(0, 1), knownEnemy(world))) return;
  for (const fleet of world.fleets) {
    if (isColonizer(world, fleet)) continue;
    if (fleet.waypoints.length > 1 || fleet.heading) continue;
    if (!isBomber(world, fleet) && !isArmed(world, fleet)) continue;
    const shields = enemyShields(world);
    const target = enemies.find((planet) => !draft.claimed.has(`war:${planet.id}`) && canReach(world, fleet, planet, false) && fightHere(world, plan, planet, fleet.tokens.map((token) => token.designId), shields))
      ?? enemies.find((planet) => canReach(world, fleet, planet, false) && fightHere(world, plan, planet, fleet.tokens.map((token) => token.designId), shields));
    if (!target) continue;
    const requested = warpForDistance(world, fleet, distance(world, fleet.x, fleet.y, target.x, target.y), false);
    const route = chooseRoute({
      from: { x: fleet.x, y: fleet.y },
      to: { x: target.x, y: target.y },
      edge: Math.max(world.size.x, world.size.y),
      requestedWarp: requested,
      role: "war",
      riskWeight: tactics().riskWeight[plan.preset] ?? 1,
      hazards: world.view.hazards,
      stops: world.owned.map((planet) => ({ id: planet.id, x: planet.x, y: planet.y })),
      wormholes: world.view.wormholes,
    });
    const waypoints: Waypoint[] = [here(fleet)];
    if (route.via) waypoints.push({ target: { kind: "planet", id: route.via.id }, warp: route.warp, task: { kind: "none" } });
    waypoints.push({ target: { kind: "planet", id: target.id }, warp: route.warp, task: { kind: "none" } });
    draft.ops.push({ op: "setWaypoints", fleetId: fleet.id, waypoints });
    draft.claimed.add(`war:${target.id}`);
    draft.jobs[fleet.id] = `attack:${target.id}`;
    if (route.reason) note(draft, route.reason);
  }
  if (aggressive) invade(world, draft, enemies);
}

function knownEnemy(world: World) {
  const intel = world.view.designs.intel.find((design) => design.slots !== null && design.owner !== world.me);
  if (!intel || !intel.slots) return null;
  return {
    id: intel.id,
    empireId: String(intel.owner),
    kind: "ship" as const,
    name: intel.name,
    notes: "",
    hullId: intel.hullId,
    imageIndex: 0,
    slots: intel.slots,
    version: 1,
    createdTurn: world.view.year,
    libraryVersion: "",
    ownerKind: "enemy-intel" as const,
    obsolete: false,
  };
}

function invade(world: World, draft: TurnDraft, enemies: World["seen"]): void {
  const target = enemies[0];
  if (!target || isTeammate(world, target.owner)) return;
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

function enemyShields(world: World): number {
  return world.view.designs.intel.reduce((sum, design) => {
    return sum + (design.slots?.filter((slot) => slot.partId && world.rules.registry.parts.get(slot.partId)?.slotType === "Shield").length ?? 0);
  }, 0);
}

function nearest(world: World, planet: { x: number; y: number }): number {
  const home = nearestOwned(world, planet.x, planet.y);
  return home ? distance(world, home.x, home.y, planet.x, planet.y) : 9999;
}
