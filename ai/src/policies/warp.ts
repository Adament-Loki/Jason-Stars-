import type { FleetState } from "@jason-stars/contracts";
import { specOf, type World } from "../state/world.js";

export function travelWarp(world: World, fleet: FleetState): number {
  let warp = 10;
  for (const token of fleet.tokens) {
    const design = world.designs.find((item) => item.id === token.designId);
    if (!design) continue;
    const spec = specOf(world, design);
    const ideal = spec.idealWarp ?? 4;
    const safe = spec.maxWarp ?? 6;
    const freeFuel = spec.fuelCapacity <= 0 || spec.fuelGeneration > 0 || spec.rangeEmpty === null;
    const chosen = freeFuel ? Math.min(safe, 6) : Math.min(ideal, safe, 6);
    warp = Math.min(warp, Math.max(1, chosen));
  }
  if (world.lrts.includes("CheapEngines")) warp = Math.min(warp, 6);
  return Math.max(1, warp === 10 ? 4 : warp);
}

export function warpForDistance(world: World, fleet: FleetState, distanceLy: number, loaded: boolean): number {
  let chosen = travelWarp(world, fleet);
  for (const token of fleet.tokens) {
    const design = world.designs.find((item) => item.id === token.designId);
    if (!design) continue;
    const spec = specOf(world, design);
    const safe = Math.min(spec.maxWarp ?? 6, 6);
    let best = chosen;
    for (let warp = safe; warp >= 1; warp -= 1) {
      const row = spec.ranges.find((item) => item.warp === warp);
      const range = row ? (loaded ? row.full : row.empty) : (spec.rangeEmpty ?? (spec.fuelCapacity <= 0 || spec.rangeEmpty === null ? 9999 : 0));
      if (range === null || range >= distanceLy * 1.05) {
        best = warp;
        break;
      }
    }
    chosen = Math.min(chosen === travelWarp(world, fleet) ? best : chosen, best);
  }
  return Math.max(1, chosen);
}
