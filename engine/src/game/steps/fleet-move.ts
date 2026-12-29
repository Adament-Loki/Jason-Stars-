import type { FleetState } from "@jason-stars/contracts";
import { emit, type TurnContext } from "../context.js";
import { relationOf } from "../combat.js";
import {
  designById,
  distanceBetween,
  dropEmptyFleets,
  ensureWaypoint,
  fleetFreeWarp,
  fleetFuelCost,
  fleetMass,
  fleetMaxSafeWarp,
  orderedFleets,
  playerByNum,
  scoopFuel,
  stepToward,
  turnRng,
  waypointPoint,
  OVERWARP_CHANCE,
  clampFuel,
  fleetFuelCapacity,
} from "../fleets.js";
import { canGateCargo, cheapEngines, shipsVanishInVoid } from "../race-rules.js";
import { applyMineDamage, hitMinefields, planetGate, spaceOf } from "../space.js";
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
      jumpStargate(ctx, fleet, next);
      continue;
    }
    const warp = Math.max(0, Math.min(10, Math.trunc(next.warp)));
    if (warp <= 0) continue;
    const dest = waypointPoint(ctx.state, fleet, next);
    if (!dest) continue;
    const safe = fleetMaxSafeWarp(ctx, fleet);
    if (safe > 0 && warp > safe) explodeOverwarp(ctx, fleet, warp);
    else failCheapEngines(ctx, fleet, warp);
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
    const point = arrived ? { x: dest.x, y: dest.y } : stepToward(ctx.state, from, dest, travel);
    fleet.x = point.x;
    fleet.y = point.y;
    if (travel > 0) fleet.orbiting = null;
    const mine = hitMinefields(ctx, fleet, from, point, warp, travel);
    if (mine.stopped) {
      point.x = mine.x;
      point.y = mine.y;
    }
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
    if (arrived && !mine.stopped && fleet.tokens.length > 0) completeArrival(ctx, fleet, dest);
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

function failCheapEngines(ctx: TurnContext, fleet: FleetState, warp: number): void {
  const player = playerByNum(ctx.state, fleet.owner);
  const economy = ctx.rules.gameConfig.economy;
  if (!player || !cheapEngines(player) || warp <= economy.cheapEngineFailWarp) return;
  const rng = turnRng(ctx.state, `cheap-engine:${fleet.id}`);
  let lost = 0;
  for (const token of fleet.tokens) {
    const max = ctx.specs.get(token.designId)?.maxWarp ?? 0;
    if (warp > max) continue;
    let kept = 0;
    for (let ship = 0; ship < token.quantity; ship += 1) {
      if (rng() < economy.cheapEngineFailChance) lost += 1;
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
  if (reached?.target.kind === "wormhole") jumpWormhole(ctx, fleet, reached.target.id, reached.target.end);
}

function jumpWormhole(ctx: TurnContext, fleet: FleetState, id: string, end: "a" | "b"): void {
  const pair = ctx.state.wormholes.find((item) => item.id === id);
  if (!pair) return;
  const dest = end === "a" ? pair.b : pair.a;
  fleet.x = dest.x;
  fleet.y = dest.y;
  fleet.orbiting = ctx.state.planets.find((planet) => planet.x === dest.x && planet.y === dest.y)?.id ?? null;
  emit(ctx, "wormholeJump", [fleet.owner], { fleetId: fleet.id, wormholeId: id, x: dest.x, y: dest.y });
}

function jumpStargate(ctx: TurnContext, fleet: FleetState, next: FleetState["waypoints"][number]): void {
  const destPoint = waypointPoint(ctx.state, fleet, next);
  const source = fleet.orbiting ? ctx.state.planets.find((planet) => planet.id === fleet.orbiting) : undefined;
  const dest = destPoint ? ctx.state.planets.find((planet) => planet.x === destPoint.x && planet.y === destPoint.y) : undefined;
  const player = playerByNum(ctx.state, fleet.owner);
  if (!source || !dest || !player || source.owner === null || dest.owner === null) {
    emit(ctx, "stargateFailed", [fleet.owner], { fleetId: fleet.id, reason: "gate" });
    return;
  }
  if (relationOf(ctx.state, fleet.owner, source.owner) !== "friend" || relationOf(ctx.state, fleet.owner, dest.owner) !== "friend") {
    emit(ctx, "stargateFailed", [fleet.owner], { fleetId: fleet.id, reason: "friend" });
    return;
  }
  const fromGate = planetGate(ctx, source.id);
  const toGate = planetGate(ctx, dest.id);
  if (!fromGate || !toGate) {
    emit(ctx, "stargateFailed", [fleet.owner], { fleetId: fleet.id, reason: "gate" });
    return;
  }
  const space = spaceOf(ctx).stargate;
  const range = distanceBetween(ctx.state, source.x, source.y, dest.x, dest.y);
  const mass = fleetMass(ctx, fleet);
  const safeMass = Math.min(fromGate.mass, toGate.mass);
  if (range > fromGate.range * space.maxRangeFactor || mass > safeMass * space.maxHullMassFactor) {
    emit(ctx, "stargateFailed", [fleet.owner], { fleetId: fleet.id, reason: "limit" });
    return;
  }
  const rangeFactor = fromGate.range <= 0 ? space.maxRangeFactor : range / fromGate.range;
  const massFactor = safeMass <= 0 ? space.maxHullMassFactor : mass / safeMass;
  const overload = Math.max(1, rangeFactor, massFactor);
  const survival = overload <= 1 ? 1 : Math.max(0, 1 - (overload - 1) / (space.maxRangeFactor - 1));
  const damagePercent = Math.floor(100 * (1 - survival));
  const jumpGate = fleet.tokens.some((token) => designById(ctx.state, token.designId)?.slots.some((slot) => slot.partId === "jump-gate"));
  if (!canGateCargo(player) && !jumpGate) {
    fleet.cargo.ironium = 0;
    fleet.cargo.boranium = 0;
    fleet.cargo.germanium = 0;
    fleet.cargo.colonists = 0;
  }
  if (damagePercent > 0) {
    const rng = turnRng(ctx.state, `stargate:${fleet.id}`);
    if (shipsVanishInVoid(player)) {
      for (const token of fleet.tokens) {
        let kept = 0;
        for (let ship = 0; ship < token.quantity; ship += 1) {
          if (rng() >= damagePercent / 3 / 100) kept += 1;
        }
        token.quantity = kept;
      }
      fleet.tokens = fleet.tokens.filter((token) => token.quantity > 0);
    }
    const damage = Math.trunc((fleet.tokens.reduce((sum, token) => sum + token.quantity, 0) * damagePercent) / 10);
    applyMineDamage(ctx, fleet, damage);
  }
  if (fleet.tokens.length === 0) return;
  fleet.waypoints = fleet.waypoints.slice(1);
  fleet.x = dest.x;
  fleet.y = dest.y;
  fleet.orbiting = dest.id;
  fleet.heading = null;
  emit(ctx, "stargateJump", [fleet.owner], { fleetId: fleet.id, planetId: dest.id, damagePercent });
}
