import type { FleetState, GameState, PlanetState, PlayerState, QueueItem } from "@jason-stars/contracts";
import { computeDesignSpec } from "../design/spec.js";
import { NEUTRAL_MODIFIERS } from "../design/availability.js";
import {
  defenseCap,
  nextPopulation,
  planetHab,
  planetMaxPopulation,
  researchShare,
  resourcesPerYear,
  scaleCost,
  type Cost,
} from "./formulas/economy.js";
import { buildsInstallations, defenseCostFactor, factoryGermanium, raceNumber } from "./race-rules.js";
import {
  distanceBetween,
  fleetFuelCost,
  fleetMaxSafeWarp,
  waypointPoint,
} from "./fleets.js";
import type { RulesBundle } from "./rules.js";
import type { TurnContext } from "./context.js";
import { lrtsOf, prtOf } from "./race-rules.js";
import { defaultEventsConfig } from "../events/config.js";
import { estimateHazardRisk, wormholeShortcut } from "../events/route.js";

export type RouteLeg = {
  distanceLy: number;
  warp: number;
  years: number;
  fuelMg: number;
  fuelOut: boolean;
  expectedHits: number;
  expectedDamage: number;
  shortcut: { id: string; distance: number } | null;
};
export type RouteEstimate = { legs: RouteLeg[]; years: number; fuelMg: number; fuelOut: boolean };

export type ProductionEstimate = { years: number; blocked: boolean; reason: string | null };

/** Years, distance, and fuel for a fleet's current waypoints. Does not move the fleet. */
export function estimateRoute(state: GameState, fleet: FleetState, rules: RulesBundle): RouteEstimate {
  const ctx = previewContext(state, rules);
  const legs: RouteLeg[] = [];
  let x = fleet.x;
  let y = fleet.y;
  let fuel = fleet.fuel;
  let fuelOut = false;
  const maxWarp = fleetMaxSafeWarp(ctx, fleet);
  for (let index = 1; index < fleet.waypoints.length; index += 1) {
    const waypoint = fleet.waypoints[index];
    if (!waypoint) continue;
    const point = waypointPoint(state, fleet, waypoint);
    if (!point) continue;
    const warp = waypoint.warp === "stargate" ? 0 : Math.max(0, Math.min(10, waypoint.warp));
    const distanceLy = distanceBetween(state, x, y, point.x, point.y);
    const years = warp <= 0 ? 0 : Math.ceil(distanceLy / (warp * warp));
    const need = fleetFuelCost(ctx, fleet, warp, distanceLy);
    const short = need > fuel;
    const profile = defaultEventsConfig.minefield.standard;
    const risk = estimateHazardRisk({
      from: { x, y },
      to: point,
      warp: warp || maxWarp,
      edge: state.size.x,
      hazards: state.hazards,
      safeWarp: profile.safeWarp,
      perLyChance: profile.perLyChance,
      perHitDamage: profile.perHitDamage,
      damageFactor: defaultEventsConfig.hazards.asteroidField.damageFactor,
    });
    const shortcut = wormholeShortcut({ x, y }, point, state.wormholes, state.size.x);
    legs.push({
      distanceLy,
      warp: warp || maxWarp,
      years,
      fuelMg: need,
      fuelOut: short,
      expectedHits: risk.expectedHits,
      expectedDamage: risk.expectedDamage,
      shortcut,
    });
    fuel = Math.max(0, fuel - need);
    fuelOut = fuelOut || short;
    x = point.x;
    y = point.y;
  }
  return {
    legs,
    years: legs.reduce((sum, leg) => sum + leg.years, 0),
    fuelMg: legs.reduce((sum, leg) => sum + leg.fuelMg, 0),
    fuelOut,
  };
}

/** Years until the planet finishes its current queue, assuming income stays the same. */
export function estimateProduction(state: GameState, planet: PlanetState, rules: RulesBundle): ProductionEstimate {
  const player = state.players.find((item) => item.num === planet.owner);
  if (!player || planet.owner === null) return { years: 0, blocked: true, reason: "unowned" };
  const ctx = previewContext(state, rules);
  const spec = planet.starbase ? ctx.specs.get(planet.starbase.designId) : undefined;
  const economy = rules.gameConfig.economy;
  const maxPop = planetMaxPopulation(player, planet, spec?.utility.maxPopulation ?? 0, economy);
  const resources = resourcesPerYear(player, planet, maxPop, economy);
  const reserved = planet.leftoverToResearch ? 0 : researchShare(resources, player.research.budgetPct);
  const income = Math.max(0, resources - reserved);
  if (income <= 0 && planet.queue.length > 0) return { years: 99, blocked: true, reason: "noResources" };
  let years = 0;
  let minerals = { ...planet.surface };
  for (const item of planet.queue) {
    const cost = queueCost(ctx, player, planet, item, economy);
    if (!cost) return { years, blocked: true, reason: item.kind };
    const count = item.kind === "starbase" ? 1 : item.quantity;
    for (let n = 0; n < count; n += 1) {
      const need = n === 0 && item.allocated ? remaining(cost, item.allocated) : cost;
      const byResources = need.resources <= 0 ? 1 : Math.ceil(need.resources / Math.max(1, income));
      const byMinerals = mineralYears(need, minerals);
      if (byMinerals === null) return { years, blocked: true, reason: "minerals" };
      const step = Math.max(1, byResources, byMinerals);
      years += step;
      minerals = {
        ironium: Math.max(0, minerals.ironium - need.ironium),
        boranium: Math.max(0, minerals.boranium - need.boranium),
        germanium: Math.max(0, minerals.germanium - need.germanium),
      };
      if (years > 99) return { years: 99, blocked: false, reason: null };
    }
  }
  void nextPopulation;
  void planetHab;
  void defenseCap;
  void buildsInstallations;
  return { years, blocked: false, reason: null };
}

function previewContext(state: GameState, rules: RulesBundle): TurnContext {
  const specs = new Map();
  for (const design of state.designs) {
    const player = state.players.find((item) => String(item.num) === design.empireId);
    if (!player) continue;
    specs.set(design.id, computeDesignSpec(design, rules.registry, {
      techLevels: { ...player.research.level },
      prt: prtOf(player),
      lrts: lrtsOf(player),
      ownedMtParts: [...player.mtPartsOwned],
      raceModifiers: { ...NEUTRAL_MODIFIERS },
    }, rules.designConfig));
  }
  return { state, rules, events: [], researchPool: new Map(), messages: [], specs, drops: [] };
}

function queueCost(
  ctx: TurnContext,
  player: PlayerState,
  planet: PlanetState,
  item: QueueItem,
  economy: RulesBundle["gameConfig"]["economy"],
): Cost | null {
  if (item.kind === "mines" || item.kind === "autoMines") return { resources: raceNumber(player, "mcost", 5), ironium: 0, boranium: 0, germanium: 0 };
  if (item.kind === "factories" || item.kind === "autoFactories") {
    return { resources: raceNumber(player, "fcost", 10), ironium: 0, boranium: 0, germanium: factoryGermanium(player, economy) };
  }
  if (item.kind === "defenses" || item.kind === "autoDefenses") return scaleCost(economy.defenseCost, defenseCostFactor(player, economy));
  if (item.kind === "scanner") return { ...economy.scannerCost };
  if (item.kind === "ship" || item.kind === "starbase") {
    const cost = ctx.specs.get(item.designId)?.cost;
    return cost ? { ...cost } : null;
  }
  return null;
}

function remaining(cost: Cost, allocated: Cost): Cost {
  return {
    resources: Math.max(0, cost.resources - allocated.resources),
    ironium: Math.max(0, cost.ironium - allocated.ironium),
    boranium: Math.max(0, cost.boranium - allocated.boranium),
    germanium: Math.max(0, cost.germanium - allocated.germanium),
  };
}

function mineralYears(cost: Cost, minerals: PlanetState["surface"]): number | null {
  const need = (have: number, want: number) => (want <= 0 ? 0 : have >= want ? 1 : null);
  const iron = need(minerals.ironium, cost.ironium);
  const bor = need(minerals.boranium, cost.boranium);
  const germ = need(minerals.germanium, cost.germanium);
  if (iron === null || bor === null || germ === null) return null;
  return 1;
}
