import { here, needsRefuel, orbitingDock, refuelTrip, retreatIfDry } from "../policies/fuel.js";
import { warpForDistance } from "../policies/warp.js";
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
    draft.ops.push({
      op: "setWaypoints",
      fleetId: fleet.id,
      waypoints: [
        here(fleet),
        { target: { kind: "planet", id: home.id }, warp: warpForDistance(world, fleet, distance(world, fleet.x, fleet.y, home.x, home.y), false), task: { kind: "none" } },
      ],
    });
    draft.jobs[fleet.id] = "return";
  }
}
