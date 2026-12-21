import type { FleetState } from "@jason-stars/contracts";
import { emit, type TurnContext } from "../context.js";
import {
  distanceBetween,
  dropEmptyFleets,
  ensureWaypoint,
  fleetFreeWarp,
  fleetFuelCost,
  fleetMaxSafeWarp,
  orderedFleets,
  scoopFuel,
  stepToward,
  turnRng,
  waypointPoint,
  OVERWARP_CHANCE,
  clampFuel,
  fleetFuelCapacity,
} from "../fleets.js";
import { hitAsteroids } from "./resolveAsteroidHits.js";

/** Step 9. Warp movement, fuel, overwarp loss, ram scoops, and asteroid hits. */
export function fleetMove(ctx: TurnContext): void {
  for (const fleet of orderedFleets(ctx.state)) {
    ensureWaypoint(fleet);
    if (fleet.waypoints.length < 2) {
      fleet.heading = null;
      continue;
    }
    const next = fleet.waypoints[1];
    if (!next) continue;
    if (next.warp === "stargate") {
      emit(ctx, "moveSkipped", [fleet.owner], { fleetId: fleet.id, reason: "stargate" });
      continue;
    }
    const warp = Math.max(0, Math.min(10, Math.trunc(next.warp)));
    if (warp <= 0) continue;
    const dest = waypointPoint(ctx.state, fleet, next);
    if (!dest) continue;
    const safe = fleetMaxSafeWarp(ctx, fleet);
    if (safe > 0 && warp > safe) explodeOverwarp(ctx, fleet, warp);
    if (fleet.tokens.length === 0) continue;
    const from = { x: fleet.x, y: fleet.y };
    const total = distanceBetween(ctx.state, fleet.x, fleet.y, dest.x, dest.y);
    let budget = warp * warp;
    if (budget < total && total - budget < 1) budget = Math.ceil(total);
    let travel = Math.min(total, budget);
    const need = fleetFuelCost(ctx, fleet, warp, travel);
    let ranOut = false;
    if (need > fleet.fuel) {
      const full = fleetFuelCost(ctx, fleet, warp, travel);
      travel = full <= 0 ? travel : travel * (fleet.fuel / full);
      ranOut = true;
    }
    const spent = ranOut ? fleet.fuel : fleetFuelCost(ctx, fleet, warp, travel);
    fleet.fuel = Math.max(0, fleet.fuel - spent);
    const arrived = travel >= total - 1e-6;
    const point = arrived ? dest : stepToward(ctx.state, from, dest, travel);
    fleet.x = point.x;
    fleet.y = point.y;
    if (travel > 0) fleet.orbiting = null;
    hitAsteroids(ctx, fleet, from, point, warp);
    if (fleet.tokens.length === 0) continue;
    if (!ranOut) {
      const made = scoopFuel(ctx, fleet, warp, travel);
      if (made > 0) {
        fleet.fuel = Math.min(fleetFuelCapacity(ctx, fleet), fleet.fuel + made);
        emit(ctx, "scoopFuel", [fleet.owner], { fleetId: fleet.id, fuel: made });
      }
    }
    if (ranOut) {
      next.warp = fleetFreeWarp(ctx, fleet);
      emit(ctx, "outOfFuel", [fleet.owner], { fleetId: fleet.id, warp: next.warp });
    }
    if (arrived && fleet.tokens.length > 0) completeArrival(ctx, fleet, dest);
    else {
      fleet.heading = { dx: dest.x - fleet.x, dy: dest.y - fleet.y, warp };
      const current = ensureWaypoint(fleet);
      current.target = { kind: "space", x: fleet.x, y: fleet.y };
      current.task = { kind: "none" };
    }
    clampFuel(ctx, fleet);
  }
  dropEmptyFleets(ctx.state);
}

function explodeOverwarp(ctx: TurnContext, fleet: FleetState, warp: number): void {
  const rng = turnRng(ctx.state, `overwarp:${fleet.id}`);
  let lost = 0;
  for (const token of fleet.tokens) {
    const max = ctx.specs.get(token.designId)?.maxWarp ?? 0;
    if (warp <= max) continue;
    let kept = 0;
    for (let ship = 0; ship < token.quantity; ship += 1) {
      if (rng() < OVERWARP_CHANCE) lost += 1;
      else kept += 1;
    }
    token.quantity = kept;
    token.damagedQuantity = Math.min(token.damagedQuantity, kept);
  }
  fleet.tokens = fleet.tokens.filter((token) => token.quantity > 0);
  if (lost > 0) emit(ctx, "overwarpLoss", [fleet.owner], { fleetId: fleet.id, ships: lost, warp });
}

function completeArrival(ctx: TurnContext, fleet: FleetState, dest: { x: number; y: number }): void {
  const reached = fleet.waypoints[1];
  fleet.waypoints = fleet.waypoints.slice(1);
  fleet.heading = null;
  fleet.x = dest.x;
  fleet.y = dest.y;
  if (reached?.target.kind === "planet") {
    const planetId = reached.target.id;
    const planet = ctx.state.planets.find((item) => item.id === planetId);
    if (planet && planet.x === dest.x && planet.y === dest.y) fleet.orbiting = planet.id;
  } else {
    const planet = ctx.state.planets.find((item) => item.x === fleet.x && item.y === fleet.y);
    fleet.orbiting = planet?.id ?? null;
  }
  if (fleet.repeatOrders && fleet.waypoints.length === 1 && reached) {
    fleet.waypoints.push({ ...reached, target: { ...reached.target }, task: { ...reached.task } });
  }
  emit(ctx, "fleetArrived", [fleet.owner], { fleetId: fleet.id, x: fleet.x, y: fleet.y });
}
