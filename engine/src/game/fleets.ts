import type { DesignSpec, FleetState, GameState, PlanetState, PlayerState, ShipDesign, Waypoint } from "@jason-stars/contracts";
import { boardDistance, wrapCoordinate, wrapDelta } from "../board.js";
import { hash32 } from "../battle/seed.js";
import { createRng } from "../rng.js";
import { fuelMg } from "../research/fitting.js";
import { readFits } from "../design/spec.js";
import type { TechPart } from "../research/library.js";
import { lrtsOf } from "./race-rules.js";
import type { TurnContext } from "./context.js";

/** Spec §4.2 stores whole colonists. Cargo capacity is in kT, and 100 colonists fill 1 kT. */
export const COLONISTS_PER_KT = 100;
export const OVERWARP_CHANCE = 0.1;
export const RADIATING_DIEOFF = 0.1;
export const REMOTE_MINE_OUTPUT = 10;
export const IFE_FUEL_FACTOR = 0.85;

export const REPAIR = {
  moving: 0.01,
  stopped: 0.02,
  orbiting: 0.03,
  ownPlanet: 0.05,
  starbase: 0.1,
} as const;

export function orderedFleets(state: GameState): FleetState[] {
  return [...state.fleets].sort((left, right) => left.id.localeCompare(right.id));
}

export function fleetById(state: GameState, id: string): FleetState | undefined {
  return state.fleets.find((fleet) => fleet.id === id);
}

export function planetById(state: GameState, id: string): PlanetState | undefined {
  return state.planets.find((planet) => planet.id === id);
}

export function playerByNum(state: GameState, num: number): PlayerState | undefined {
  return state.players.find((player) => player.num === num);
}

export function designById(state: GameState, id: string): ShipDesign | undefined {
  return state.designs.find((design) => design.id === id);
}

export function ensureWaypoint(fleet: FleetState): Waypoint {
  const current = fleet.waypoints[0];
  if (current) return current;
  const waypoint: Waypoint = {
    target: fleet.orbiting ? { kind: "planet", id: fleet.orbiting } : { kind: "space", x: fleet.x, y: fleet.y },
    warp: 0,
    task: { kind: "none" },
  };
  fleet.waypoints = [waypoint];
  return waypoint;
}

export function orbitingPlanet(state: GameState, fleet: FleetState): PlanetState | undefined {
  if (!fleet.orbiting) return undefined;
  return planetById(state, fleet.orbiting);
}

export function specOf(ctx: TurnContext, designId: string): DesignSpec | undefined {
  return ctx.specs.get(designId);
}

export function shipCount(fleet: FleetState): number {
  return fleet.tokens.reduce((sum, token) => sum + token.quantity, 0);
}

export function cargoKt(fleet: FleetState): number {
  return fleet.cargo.ironium + fleet.cargo.boranium + fleet.cargo.germanium + fleet.cargo.colonists / COLONISTS_PER_KT;
}

export function fleetMass(ctx: TurnContext, fleet: FleetState): number {
  let mass = cargoKt(fleet);
  for (const token of fleet.tokens) mass += (specOf(ctx, token.designId)?.mass ?? 0) * token.quantity;
  return mass;
}

export function fleetCargoCapacity(ctx: TurnContext, fleet: FleetState): number {
  return fleet.tokens.reduce((sum, token) => sum + (specOf(ctx, token.designId)?.cargo ?? 0) * token.quantity, 0);
}

export function fleetFuelCapacity(ctx: TurnContext, fleet: FleetState): number {
  return fleet.tokens.reduce((sum, token) => sum + (specOf(ctx, token.designId)?.fuelCapacity ?? 0) * token.quantity, 0);
}

export function fleetIsColonizer(ctx: TurnContext, fleet: FleetState): boolean {
  return fleet.tokens.some((token) => {
    if (specOf(ctx, token.designId)?.utility.colonizer === true) return true;
    const design = designById(ctx.state, token.designId);
    const hull = design ? ctx.rules.registry.hulls.get(design.hullId) : undefined;
    const hullType = hull?.document && typeof hull.document === "object" ? (hull.document as { hullType?: unknown }).hullType : "";
    return hullType === "Colonizer";
  });
}

export function fleetMiningRate(ctx: TurnContext, fleet: FleetState): number {
  return fleet.tokens.reduce((sum, token) => sum + (specOf(ctx, token.designId)?.utility.mining ?? 0) * token.quantity, 0);
}

export function travelEngines(ctx: TurnContext, designId: string): TechPart[] {
  const design = designById(ctx.state, designId);
  if (!design) return [];
  const hull = ctx.rules.registry.hulls.get(design.hullId) ?? ctx.rules.registry.parts.get(design.hullId);
  if (!hull) return [];
  return readFits(design, hull, ctx.rules.registry)
    .filter((fit) => fit.part.engineRole === "travel")
    .flatMap((fit) => Array.from({ length: fit.quantity }, () => fit.part));
}

export function designHasRadiating(ctx: TurnContext, designId: string): boolean {
  const design = designById(ctx.state, designId);
  if (!design) return false;
  const hull = ctx.rules.registry.hulls.get(design.hullId) ?? ctx.rules.registry.parts.get(design.hullId);
  if (!hull) return false;
  return readFits(design, hull, ctx.rules.registry).some((fit) => fit.part.stats.radiating === true);
}

export function fleetMaxSafeWarp(ctx: TurnContext, fleet: FleetState): number {
  let warp = 10;
  let any = false;
  for (const token of fleet.tokens) {
    const max = specOf(ctx, token.designId)?.maxWarp;
    if (max === null || max === undefined) continue;
    any = true;
    warp = Math.min(warp, max);
  }
  return any ? warp : 0;
}

export function fleetFreeWarp(ctx: TurnContext, fleet: FleetState): number {
  let free = 10;
  let any = false;
  for (const token of fleet.tokens) {
    const engines = travelEngines(ctx, token.designId);
    if (engines.length === 0) continue;
    any = true;
    const shipFree = Math.min(...engines.map((part) => (typeof part.stats.freeSpeed === "number" ? part.stats.freeSpeed : 0)));
    free = Math.min(free, shipFree);
  }
  return any ? free : 0;
}

export function fuelFactor(player: PlayerState | undefined): number {
  return player && lrtsOf(player).includes("ImprovedFuelEfficiency") ? IFE_FUEL_FACTOR : 1;
}

/** Fuel in mg for the whole fleet. Cargo rides on the ships; maneuver engines are ignored. */
export function fleetFuelCost(ctx: TurnContext, fleet: FleetState, warp: number, distanceLy: number): number {
  if (warp <= 0 || distanceLy <= 0) return 0;
  const player = playerByNum(ctx.state, fleet.owner);
  const factor = fuelFactor(player);
  const capacity = fleetCargoCapacity(ctx, fleet);
  let remainingCargo = cargoKt(fleet);
  let fuel = 0;
  const tokens = [...fleet.tokens].sort((left, right) => left.designId.localeCompare(right.designId));
  for (const token of tokens) {
    const spec = specOf(ctx, token.designId);
    if (!spec || token.quantity <= 0) continue;
    const engines = travelEngines(ctx, token.designId);
    const room = Math.max(0, spec.cargo * token.quantity);
    const carried = capacity <= 0 ? 0 : Math.min(remainingCargo, room);
    remainingCargo -= carried;
    const mass = spec.mass * token.quantity + carried;
    const raw = fuelMg({
      shipMassKT: mass,
      warp,
      travelEngines: engines,
      distanceLy: Math.ceil(distanceLy),
      config: ctx.rules.registry.config,
    });
    fuel += factor === 1 ? raw : Math.ceil(raw * factor);
  }
  return fuel;
}

export function scoopFuel(ctx: TurnContext, fleet: FleetState, warp: number, distanceLy: number): number {
  let generated = 0;
  for (const token of fleet.tokens) {
    const engines = travelEngines(ctx, token.designId).filter((part) => part.stats.ramScoop === true);
    for (const engine of engines) {
      const free = typeof engine.stats.freeSpeed === "number" ? engine.stats.freeSpeed : 0;
      const gap = free - warp;
      const perLy = gap === 0 ? 1 : gap === 1 ? 3 : gap === 2 ? 6 : gap >= 3 ? 10 : 0;
      generated += perLy * distanceLy * token.quantity;
    }
  }
  return Math.trunc(generated);
}

export function waypointPoint(state: GameState, fleet: FleetState, waypoint: Waypoint): { x: number; y: number } | null {
  if (waypoint.target.kind === "planet") {
    const planet = planetById(state, waypoint.target.id);
    return planet ? { x: planet.x, y: planet.y } : null;
  }
  if (waypoint.target.kind === "space") return { x: waypoint.target.x, y: waypoint.target.y };
  if (waypoint.target.kind === "fleet") {
    const other = fleetById(state, waypoint.target.id);
    return other ? { x: other.x, y: other.y } : null;
  }
  if (waypoint.target.kind === "wormhole") {
    const wormholeId = waypoint.target.id;
    const end = waypoint.target.end;
    const pair = state.wormholes.find((item) => item.id === wormholeId);
    if (!pair) return null;
    return end === "b" ? { x: pair.b.x, y: pair.b.y } : { x: pair.a.x, y: pair.a.y };
  }
  if (waypoint.target.kind === "mysteryTrader") {
    const traders = state.mysteryTrader?.traders ?? [];
    let best: { x: number; y: number } | null = null;
    let bestDist = Number.POSITIVE_INFINITY;
    for (const trader of traders) {
      const dist = boardDistance(fleet.x, fleet.y, trader.x, trader.y, state.size.x, state.size.y);
      if (dist < bestDist) {
        best = { x: trader.x, y: trader.y };
        bestDist = dist;
      }
    }
    return best;
  }
  return null;
}

export function distanceBetween(state: GameState, ax: number, ay: number, bx: number, by: number): number {
  return boardDistance(ax, ay, bx, by, state.size.x, state.size.y);
}

export function stepToward(
  state: GameState,
  from: { x: number; y: number },
  to: { x: number; y: number },
  distance: number,
): { x: number; y: number } {
  const dx = wrapDelta(to.x - from.x, state.size.x);
  const dy = wrapDelta(to.y - from.y, state.size.y);
  const span = Math.hypot(dx, dy);
  if (span <= 0 || distance >= span) return { x: to.x, y: to.y };
  const scale = distance / span;
  return {
    x: wrapCoordinate(Math.round(from.x + dx * scale), state.size.x),
    y: wrapCoordinate(Math.round(from.y + dy * scale), state.size.y),
  };
}

export function turnRng(state: GameState, label: string): () => number {
  return createRng(hash32(`${state.gameSeed}:${state.year}:${label}`));
}

export function dropEmptyFleets(state: GameState): void {
  state.fleets = state.fleets.filter((fleet) => shipCount(fleet) > 0);
}

export function clampCargo(ctx: TurnContext, fleet: FleetState): void {
  const capacity = fleetCargoCapacity(ctx, fleet);
  let used = cargoKt(fleet);
  if (used <= capacity) return;
  const dropColonists = Math.min(fleet.cargo.colonists, Math.ceil((used - capacity) * COLONISTS_PER_KT));
  fleet.cargo.colonists -= dropColonists;
  used = cargoKt(fleet);
  for (const mineral of ["germanium", "boranium", "ironium"] as const) {
    if (used <= capacity) break;
    const drop = Math.min(fleet.cargo[mineral], Math.ceil(used - capacity));
    fleet.cargo[mineral] -= drop;
    used = cargoKt(fleet);
  }
}

export function clampFuel(ctx: TurnContext, fleet: FleetState): void {
  fleet.fuel = Math.max(0, Math.min(fleet.fuel, fleetFuelCapacity(ctx, fleet)));
}

export function nextFleetNum(state: GameState, owner: number): number {
  const used = state.fleets.filter((fleet) => fleet.owner === owner).map((fleet) => fleet.num);
  return (used.length === 0 ? 0 : Math.max(...used)) + 1;
}

export function spawnFleet(
  ctx: TurnContext,
  planet: PlanetState,
  owner: number,
  design: ShipDesign,
  quantity: number,
): FleetState {
  const spec = specOf(ctx, design.id);
  const id = `f${ctx.state.nextId.fleet}`;
  ctx.state.nextId.fleet += 1;
  const fleet: FleetState = {
    id,
    owner,
    name: design.name,
    num: nextFleetNum(ctx.state, owner),
    x: planet.x,
    y: planet.y,
    orbiting: planet.id,
    tokens: [{ designId: design.id, quantity, damagedQuantity: 0, damagePerShip: 0 }],
    cargo: { ironium: 0, boranium: 0, germanium: 0, colonists: 0 },
    fuel: (spec?.fuelCapacity ?? 0) * quantity,
    waypoints: [{ target: { kind: "planet", id: planet.id }, warp: 0, task: { kind: "none" } }],
    battlePlanId: ctx.state.players.find((player) => player.num === owner)?.battlePlans.find((plan) => plan.isDefault)?.id
      ?? ctx.state.players.find((player) => player.num === owner)?.battlePlans[0]?.id
      ?? "default",
    repeatOrders: false,
    heading: null,
    age: 0,
    idleTurns: 0,
  };
  if (planet.routeTarget) {
    const dest = planetById(ctx.state, planet.routeTarget);
    if (dest) {
      const warp = spec?.idealWarp ?? spec?.maxWarp ?? 6;
      fleet.waypoints.push({ target: { kind: "planet", id: dest.id }, warp, task: { kind: "none" } });
    }
  }
  ctx.state.fleets.push(fleet);
  return fleet;
}

export function designCostOf(ctx: TurnContext, designId: string): { resources: number; ironium: number; boranium: number; germanium: number } {
  const cost = specOf(ctx, designId)?.cost;
  return cost ? { ...cost } : { resources: 0, ironium: 0, boranium: 0, germanium: 0 };
}

export function dockCapacity(ctx: TurnContext, planet: PlanetState): number {
  if (!planet.starbase) return 0;
  return specOf(ctx, planet.starbase.designId)?.utility.dockCapacity ?? 0;
}

export function hullMass(ctx: TurnContext, designId: string): number {
  return specOf(ctx, designId)?.mass ?? 0;
}
