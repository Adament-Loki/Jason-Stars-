import type {
  BattleEnvironment,
  BattleSetup,
  FleetState,
  GameState,
  PlanetState,
  Relation,
  ShipDesign,
} from "@jason-stars/contracts";
import { BATTLE_SCHEMA_VERSION } from "@jason-stars/contracts";
import { hash32 } from "../battle/seed.js";
import { defaultEventsConfig } from "../events/config.js";
import { hazardsAt } from "../events/hazards.js";
import { designById, playerByNum } from "./fleets.js";
import { lrtsOf, prtOf } from "./race-rules.js";

export type BattleLocation = {
  id: string;
  x: number;
  y: number;
  planet: PlanetState | null;
  fleets: FleetState[];
};

export function sameTeam(state: GameState, a: number, b: number): boolean {
  const left = state.seats.find((seat) => seat.num === a);
  const right = state.seats.find((seat) => seat.num === b);
  return left?.team != null && left.team === right?.team;
}

export function relationOf(state: GameState, from: number, to: number): Relation {
  if (from === to) return "friend";
  if (sameTeam(state, from, to)) return "friend";
  const player = playerByNum(state, from);
  const stored = player?.relations[String(to)];
  if (stored === "friend" || stored === "neutral" || stored === "enemy") return stored;
  return "enemy";
}

export function isEnemy(state: GameState, from: number, to: number): boolean {
  return relationOf(state, from, to) === "enemy";
}

export function locationsOf(state: GameState): BattleLocation[] {
  const groups = new Map<string, BattleLocation>();
  for (const fleet of [...state.fleets].sort((left, right) => left.id.localeCompare(right.id))) {
    const planet = planetAt(state, fleet);
    const id = planet ? planet.id : `space:${fleet.x}:${fleet.y}`;
    const group = groups.get(id) ?? {
      id,
      x: planet?.x ?? fleet.x,
      y: planet?.y ?? fleet.y,
      planet,
      fleets: [],
    };
    group.fleets.push(fleet);
    groups.set(id, group);
  }
  for (const planet of state.planets) {
    if (!planet.starbase || groups.has(planet.id)) continue;
    groups.set(planet.id, { id: planet.id, x: planet.x, y: planet.y, planet, fleets: [] });
  }
  return [...groups.values()].sort((left, right) => left.id.localeCompare(right.id));
}

export function environmentAt(state: GameState, x: number, y: number): BattleEnvironment | undefined {
  const hazards = hazardsAt(state.hazards, { x, y }, state.size.x, state.year);
  if (hazards.length === 0) return undefined;
  const ionic = hazards.some((hazard) => hazard.kind === "ionicNebula");
  const methane = hazards.some((hazard) => hazard.kind === "methaneCloud");
  return {
    hazards: hazards.map((hazard) => ({ id: hazard.id, kind: hazard.kind })),
    shieldFactor: ionic ? defaultEventsConfig.hazards.ionicNebula.shieldFactor : 1,
    torpedoesDisabled: methane,
  };
}

export function battleSetup(state: GameState, location: BattleLocation): BattleSetup {
  const owners = new Set<number>();
  for (const fleet of location.fleets) owners.add(fleet.owner);
  if (location.planet?.starbase && location.planet.owner !== null) owners.add(location.planet.owner);
  const players = [...owners].sort((a, b) => a - b).flatMap((num) => {
    const player = playerByNum(state, num);
    if (!player) return [];
    return [{
      num,
      name: player.name,
      race: { prt: prtOf(player), lrts: lrtsOf(player) },
    }];
  });
  const relations: NonNullable<BattleSetup["relations"]> = [];
  for (let i = 0; i < players.length; i += 1) {
    for (let j = i + 1; j < players.length; j += 1) {
      const a = players[i]?.num;
      const b = players[j]?.num;
      if (a === undefined || b === undefined) continue;
      relations.push({ a, b, status: relationOf(state, a, b) });
    }
  }
  const designIds = new Set<string>();
  for (const fleet of location.fleets) {
    for (const token of fleet.tokens) designIds.add(token.designId);
  }
  if (location.planet?.starbase) designIds.add(location.planet.starbase.designId);
  const designs = [...designIds].sort().flatMap((id) => {
    const design = designById(state, id);
    return design ? [setupDesign(design)] : [];
  });
  const plans = state.players.flatMap((player) => player.battlePlans.map((plan) => ({ owner: player.num, plan })));
  const setup: BattleSetup = {
    schemaVersion: BATTLE_SCHEMA_VERSION,
    seed: hash32(`${state.gameSeed}:${state.year}:${location.id}`),
    location: location.planet
      ? { kind: "planet", planetId: location.planet.id, name: location.planet.name }
      : { kind: "deepSpace", name: location.id },
    players,
    relations,
    designs,
    fleets: location.fleets.map((fleet) => ({
      id: fleet.id,
      owner: fleet.owner,
      fleetNum: fleet.num,
      planId: planIdOf(state, fleet),
      cargo: { ...fleet.cargo },
      tokens: fleet.tokens.map((token) => ({
        designId: token.designId,
        quantity: token.quantity,
        quantityDamaged: token.damagedQuantity,
        damagePerShip: token.damagePerShip,
      })),
    })),
    plans,
  };
  if (location.planet?.starbase && location.planet.owner !== null) {
    const owner = playerByNum(state, location.planet.owner);
    const planId = owner?.battlePlans.some((plan) => plan.id === "starbase") ? "starbase" : planFallback(owner?.battlePlans ?? []);
    setup.starbase = { owner: location.planet.owner, designId: location.planet.starbase.designId, planId };
  }
  const environment = environmentAt(state, location.x, location.y);
  if (environment) setup.environment = environment;
  return setup;
}

function planetAt(state: GameState, fleet: FleetState): PlanetState | null {
  if (fleet.orbiting) return state.planets.find((planet) => planet.id === fleet.orbiting) ?? null;
  return state.planets.find((planet) => planet.x === fleet.x && planet.y === fleet.y) ?? null;
}

function setupDesign(design: ShipDesign): BattleSetup["designs"][number] {
  return {
    id: design.id,
    owner: Number(design.empireId),
    name: design.name,
    hullId: design.hullId,
    slots: design.slots.flatMap((slot) => {
      if (!slot.partId || slot.quantity <= 0) return [];
      return [{ slotIndex: slot.slotIndex, componentId: slot.partId, count: slot.quantity }];
    }),
  };
}

function planIdOf(state: GameState, fleet: FleetState): string {
  const player = playerByNum(state, fleet.owner);
  if (player?.battlePlans.some((plan) => plan.id === fleet.battlePlanId)) return fleet.battlePlanId;
  return planFallback(player?.battlePlans ?? []);
}

function planFallback(plans: readonly { id: string; isDefault?: boolean }[]): string {
  return plans.find((plan) => plan.isDefault)?.id ?? plans[0]?.id ?? "default";
}
