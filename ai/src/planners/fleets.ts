import { here, needsRefuel, orbitingDock, refuelTrip, retreatIfDry } from "../policies/fuel.js";
import { chooseRoute } from "../policies/route.js";
import { warpForDistance } from "../policies/warp.js";
import { tactics } from "../tactics.js";
import { note } from "../trace.js";
import { distance } from "../state/world.js";
import { nearestOwned, type World } from "../state/world.js";
import type { TurnDraft } from "../types.js";

export function planFleets(world: World, draft: TurnDraft): void {
  for (const fleet of world.fleets) {
    const dry = retreatIfDry(world, fleet);
    if (dry) {
      draft.ops.push({ op: "setWaypoints", fleetId: fleet.id, waypoints: dry });
      draft.jobs[fleet.id] = "refuel";
      continue;
    }
    if (draft.jobs[fleet.id]) continue;
    if (needsRefuel(world, fleet) && !orbitingDock(world, fleet)) {
      const dock = refuelTrip(world, fleet);
      if (dock) {
        draft.ops.push({ op: "setWaypoints", fleetId: fleet.id, waypoints: dock });
        draft.jobs[fleet.id] = "refuel";
        continue;
      }
    }
    if (fleet.waypoints.length > 1 || fleet.heading) continue;
    const home = nearestOwned(world, fleet.x, fleet.y);
    if (!home) continue;
    if (fleet.orbiting === home.id) {
      draft.ops.push({
        op: "setWaypoints",
        fleetId: fleet.id,
        waypoints: [{ ...here(fleet), task: { kind: "none" } }],
      });
      draft.jobs[fleet.id] = "hold";
      continue;
    }
    const requested = warpForDistance(world, fleet, distance(world, fleet.x, fleet.y, home.x, home.y), false);
    const route = chooseRoute({
      from: { x: fleet.x, y: fleet.y },
      to: { x: home.x, y: home.y },
      edge: Math.max(world.size.x, world.size.y),
      requestedWarp: requested,
      role: "freighter",
      riskWeight: tactics().riskWeight.balanced,
      hazards: world.view.hazards,
      stops: world.owned.map((planet) => ({ id: planet.id, x: planet.x, y: planet.y })),
      wormholes: world.view.wormholes,
    });
    const waypoints = [here(fleet)];
    if (route.via) waypoints.push({ target: { kind: "planet" as const, id: route.via.id }, warp: route.warp, task: { kind: "none" as const } });
    waypoints.push({ target: { kind: "planet", id: home.id }, warp: route.warp, task: { kind: "none" } });
    draft.ops.push({ op: "setWaypoints", fleetId: fleet.id, waypoints });
    if (route.reason) note(draft, route.reason);
    draft.jobs[fleet.id] = "return";
  }
}
