import type { FleetState, PlanetState, TransportOp } from "@jason-stars/contracts";

import { emit, type TurnContext } from "../context.js";
import {
  COLONISTS_PER_KT,
  cargoKt,
  clampCargo,
  clampFuel,
  designCostOf,
  dropEmptyFleets,
  ensureWaypoint,
  fleetById,
  fleetCargoCapacity,
  fleetFuelCapacity,
  fleetIsColonizer,
  orbitingPlanet,
  orderedFleets,
  playerByNum,
  shipCount,
} from "../fleets.js";
import { isEnemy } from "../combat.js";
import { lrtsOf } from "../race-rules.js";

const MINERALS = ["ironium", "boranium", "germanium"] as const;

/** Step 3. Scrap at waypoint 0. */
export function fleetScrap(ctx: TurnContext): void {
  for (const fleet of orderedFleets(ctx.state)) {
    const waypoint = ensureWaypoint(fleet);
    if (waypoint.task.kind !== "scrap") continue;
    scrapFleet(ctx, fleet, false);
  }
  dropEmptyFleets(ctx.state);
}

/** Step 4. Unload cargo at waypoint 0. */
export function fleetUnload(ctx: TurnContext): void {
  transferAt(ctx, "unload");
}

/** Step 6. Load, merge, and route at waypoint 0. */
export function fleetLoad(ctx: TurnContext): void {
  transferAt(ctx, "load");
  mergeTagged(ctx);
  applyRoute(ctx);
}

export function scrapFleet(ctx: TurnContext, fleet: FleetState, colonize: boolean): void {
  const planet = orbitingPlanet(ctx.state, fleet);
  const player = playerByNum(ctx.state, fleet.owner);
  if (planet && player) {
    const recovered = scrapReturn(ctx, fleet, planet, player.num, colonize);
    planet.surface.ironium += recovered.ironium;
    planet.surface.boranium += recovered.boranium;
    planet.surface.germanium += recovered.germanium;
    if (!colonize && recovered.resources > 0) planet.leftoverToResearch = planet.leftoverToResearch;
    if (planet.owner === fleet.owner) {
      planet.surface.ironium += fleet.cargo.ironium;
      planet.surface.boranium += fleet.cargo.boranium;
      planet.surface.germanium += fleet.cargo.germanium;
      planet.population += fleet.cargo.colonists;
    } else {
      planet.surface.ironium += fleet.cargo.ironium;
      planet.surface.boranium += fleet.cargo.boranium;
      planet.surface.germanium += fleet.cargo.germanium;
    }
    if (recovered.resources > 0 && planet.owner !== null) {
      const owner = playerByNum(ctx.state, planet.owner);
      if (owner) owner.stats.resources += recovered.resources;
    }
  }
  emit(ctx, colonize ? "fleetColonized" : "fleetScrapped", [fleet.owner], { fleetId: fleet.id, planetId: planet?.id ?? null });
  fleet.tokens = [];
  fleet.cargo = { ironium: 0, boranium: 0, germanium: 0, colonists: 0 };
  fleet.fuel = 0;
}

function scrapReturn(
  ctx: TurnContext,
  fleet: FleetState,
  planet: PlanetState,
  owner: number,
  colonize: boolean,
): { ironium: number; boranium: number; germanium: number; resources: number } {
  let ironium = 0;
  let boranium = 0;
  let germanium = 0;
  let resources = 0;
  for (const token of fleet.tokens) {
    const cost = designCostOf(ctx, token.designId);
    ironium += cost.ironium * token.quantity;
    boranium += cost.boranium * token.quantity;
    germanium += cost.germanium * token.quantity;
    resources += cost.resources * token.quantity;
  }
  const player = playerByNum(ctx.state, owner);
  const recycling = player ? lrtsOf(player).includes("UltimateRecycling") : false;
  const docked = planet.starbase !== null;
  let mineralFactor = 1 / 3;
  let resourceFactor = 0;
  if (colonize) mineralFactor = 0.75;
  else if (docked) {
    mineralFactor = recycling ? 0.9 : 0.8;
    resourceFactor = recycling ? 0.7 : 0;
  } else if (recycling) mineralFactor = 0.45;
  let bonus = 0;
  if (resourceFactor > 0) {
    const scaled = Math.round(resources * resourceFactor);
    const production = Math.max(0, planet.population > 0 ? planet.factories : 0);
    bonus = production + scaled <= 0 ? 0 : Math.trunc((production * scaled) / (production + scaled));
  }
  return {
    ironium: Math.trunc(ironium * mineralFactor),
    boranium: Math.trunc(boranium * mineralFactor),
    germanium: Math.trunc(germanium * mineralFactor),
    resources: bonus,
  };
}

function transferAt(ctx: TurnContext, mode: "load" | "unload"): void {
  for (const fleet of orderedFleets(ctx.state)) {
    const waypoint = ensureWaypoint(fleet);
    if (waypoint.task.kind !== "transport") continue;
    const planet = orbitingPlanet(ctx.state, fleet);
    if (!planet) continue;
    applyTransport(ctx, fleet, planet, waypoint.task.ops, mode);
    clampCargo(ctx, fleet);
    clampFuel(ctx, fleet);
  }
}

export function applyTransport(
  ctx: TurnContext,
  fleet: FleetState,
  planet: PlanetState,
  ops: Record<"ironium" | "boranium" | "germanium" | "colonists" | "fuel", TransportOp>,
  mode: "load" | "unload" | "both",
): void {
  for (const mineral of MINERALS) {
    applyOne(ctx, fleet, planet, mineral, ops[mineral], mode);
  }
  applyOne(ctx, fleet, planet, "colonists", ops.colonists, mode);
  applyFuel(ctx, fleet, planet, ops.fuel, mode);
}

function applyOne(
  ctx: TurnContext,
  fleet: FleetState,
  planet: PlanetState,
  key: "ironium" | "boranium" | "germanium" | "colonists",
  op: TransportOp,
  mode: "load" | "unload" | "both",
): void {
  const loading = op.action === "loadAll" || op.action === "loadAmount" || op.action === "fillPercent" || op.action === "loadDunnage";
  const unloading = op.action === "unloadAll" || op.action === "unloadAmount" || op.action === "setAmountTo" || op.action === "setWaypointTo";
  if (mode === "load" && !loading && op.action !== "setAmountTo") return;
  if (mode === "unload" && !unloading) return;
  if (key === "colonists" && planet.owner !== fleet.owner && loading) return;
  if (key === "colonists" && planet.owner !== null && planet.owner !== fleet.owner && isEnemy(ctx.state, fleet.owner, planet.owner) && (mode === "unload" || mode === "both") && unloading) {
    const fleetAmount = fleet.cargo.colonists;
    let moved = 0;
    if (op.action === "unloadAll") moved = fleetAmount;
    else if (op.action === "unloadAmount") moved = Math.min(fleetAmount, Math.max(0, op.amount ?? 0));
    else if (op.action === "setAmountTo" || op.action === "setWaypointTo") moved = Math.max(0, fleetAmount - Math.max(0, op.amount ?? 0));
    if (moved > 0) {
      fleet.cargo.colonists -= moved;
      ctx.drops.push({ planetId: planet.id, attacker: fleet.owner, colonists: moved, fleetId: fleet.id, colonize: false });
    }
    return;
  }
  const fleetAmount = fleet.cargo[key];
  const planetAmount = key === "colonists" ? planet.population : planet.surface[key];
  const unit = key === "colonists" ? COLONISTS_PER_KT : 1;
  if (op.action === "loadAll" || op.action === "loadDunnage") {
    const roomKt = Math.max(0, fleetCargoCapacity(ctx, fleet) - cargoKt(fleet));
    const room = key === "colonists" ? Math.floor(roomKt * COLONISTS_PER_KT) : Math.floor(roomKt);
    const moved = Math.min(planetAmount, room);
    shift(fleet, planet, key, moved);
    return;
  }
  if (op.action === "unloadAll") {
    shift(fleet, planet, key, -fleetAmount);
    return;
  }
  if (op.action === "loadAmount") {
    shift(fleet, planet, key, Math.min(planetAmount, Math.max(0, op.amount ?? 0)));
    return;
  }
  if (op.action === "unloadAmount") {
    shift(fleet, planet, key, -Math.min(fleetAmount, Math.max(0, op.amount ?? 0)));
    return;
  }
  if (op.action === "fillPercent") {
    const targetKt = fleetCargoCapacity(ctx, fleet) * Math.max(0, Math.min(100, op.amount ?? 0)) / 100;
    const target = key === "colonists" ? Math.floor(targetKt * COLONISTS_PER_KT) : Math.floor(targetKt);
    if (target > fleetAmount) shift(fleet, planet, key, Math.min(planetAmount, target - fleetAmount));
    return;
  }
  if (op.action === "setAmountTo" || op.action === "setWaypointTo") {
    const target = Math.max(0, op.amount ?? 0);
    if (target > fleetAmount) shift(fleet, planet, key, Math.min(planetAmount, target - fleetAmount));
    else shift(fleet, planet, key, target - fleetAmount);
  }
  void unit;
}

function applyFuel(
  ctx: TurnContext,
  fleet: FleetState,
  planet: PlanetState,
  op: TransportOp,
  mode: "load" | "unload" | "both",
): void {
  const capacity = fleetFuelCapacity(ctx, fleet);
  if ((mode === "load" || mode === "both") && (op.action === "loadAll" || op.action === "fillPercent")) {
    fleet.fuel = capacity;
  }
  if ((mode === "unload" || mode === "both") && op.action === "unloadAll") fleet.fuel = 0;
  if (op.action === "setAmountTo") fleet.fuel = Math.max(0, Math.min(capacity, op.amount ?? 0));
  void planet;
}

function shift(
  fleet: FleetState,
  planet: PlanetState,
  key: "ironium" | "boranium" | "germanium" | "colonists",
  amount: number,
): void {
  if (amount === 0) return;
  if (key === "colonists") {
    if (amount > 0) {
      const moved = Math.min(amount, Math.max(0, planet.population - 1));
      planet.population -= moved;
      fleet.cargo.colonists += moved;
    } else {
      const moved = Math.min(-amount, fleet.cargo.colonists);
      fleet.cargo.colonists -= moved;
      planet.population += moved;
    }
    return;
  }
  if (amount > 0) {
    const moved = Math.min(amount, planet.surface[key]);
    planet.surface[key] -= moved;
    fleet.cargo[key] += moved;
  } else {
    const moved = Math.min(-amount, fleet.cargo[key]);
    fleet.cargo[key] -= moved;
    planet.surface[key] += moved;
  }
}

function mergeTagged(ctx: TurnContext): void {
  for (const fleet of orderedFleets(ctx.state)) {
    const waypoint = ensureWaypoint(fleet);
    if (waypoint.task.kind !== "merge") continue;
    const target = fleetById(ctx.state, waypoint.task.fleetId);
    if (!target || target.owner !== fleet.owner || target.id === fleet.id) continue;
    if (target.x !== fleet.x || target.y !== fleet.y) continue;
    mergeInto(ctx, target, fleet);
  }
  dropEmptyFleets(ctx.state);
}

export function mergeInto(ctx: TurnContext, target: FleetState, source: FleetState): void {
  for (const token of source.tokens) {
    const existing = target.tokens.find((item) => item.designId === token.designId);
    if (existing) {
      existing.quantity += token.quantity;
      existing.damagedQuantity += token.damagedQuantity;
      existing.damagePerShip = Math.max(existing.damagePerShip, token.damagePerShip);
    } else target.tokens.push({ ...token });
  }
  target.cargo.ironium += source.cargo.ironium;
  target.cargo.boranium += source.cargo.boranium;
  target.cargo.germanium += source.cargo.germanium;
  target.cargo.colonists += source.cargo.colonists;
  target.fuel += source.fuel;
  source.tokens = [];
  clampCargo(ctx, target);
  clampFuel(ctx, target);
  emit(ctx, "fleetsMerged", [target.owner], { targetFleetId: target.id, fleetId: source.id });
}

function applyRoute(ctx: TurnContext): void {
  for (const fleet of orderedFleets(ctx.state)) {
    const waypoint = ensureWaypoint(fleet);
    if (waypoint.task.kind !== "route") continue;
    const planet = orbitingPlanet(ctx.state, fleet);
    if (!planet?.routeTarget) continue;
    fleet.waypoints = [
      waypoint,
      { target: { kind: "planet", id: planet.routeTarget }, warp: fleetMaxWarpOrSix(ctx, fleet), task: { kind: "route" } },
    ];
  }
}

function fleetMaxWarpOrSix(ctx: TurnContext, fleet: FleetState): number {
  const warp = ctx.specs.get(fleet.tokens[0]?.designId ?? "")?.idealWarp;
  return warp && warp > 0 ? warp : 6;
}

export function fleetStillThere(fleet: FleetState): boolean {
  return shipCount(fleet) > 0;
}

export function colonizerReady(ctx: TurnContext, fleet: FleetState): boolean {
  return fleetIsColonizer(ctx, fleet) && fleet.cargo.colonists > 0;
}
