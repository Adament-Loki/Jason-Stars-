import type { Minerals } from "@jason-stars/contracts";
import { emit, type TurnContext } from "../context.js";
import { homeworldConc, miningOutput, depleteConcentration } from "../formulas/economy.js";
import {
  RADIATING_DIEOFF,
  REPAIR,
  REMOTE_MINE_OUTPUT,
  clampFuel,
  designHasRadiating,
  dockCapacity,
  dropEmptyFleets,
  ensureWaypoint,
  fleetFuelCapacity,
  fleetMiningRate,
  orbitingPlanet,
  orderedFleets,
  playerByNum,
  specOf,
} from "../fleets.js";
import { lrtsOf, prtOf } from "../race-rules.js";
import { applyTransport, mergeInto, scrapFleet } from "./fleet-tasks.js";
import { colonizeWaypoint as colonizeAt } from "./fleet-colonize.js";
import { resolveColonistDrops } from "./invade.js";

const MINERALS: (keyof Minerals)[] = ["ironium", "boranium", "germanium"];

/** Step 10. Radiating engines kill colonists aboard. IL breeding waits for the race-rules step. */
export function fleetRadiatingEngineDieoff(ctx: TurnContext): void {
  for (const fleet of orderedFleets(ctx.state)) {
    if (fleet.cargo.colonists <= 0) continue;
    if (!fleet.tokens.some((token) => designHasRadiating(ctx, token.designId))) continue;
    const lost = Math.trunc(fleet.cargo.colonists * RADIATING_DIEOFF);
    if (lost <= 0) continue;
    fleet.cargo.colonists -= lost;
    emit(ctx, "radiatingDieoff", [fleet.owner], { fleetId: fleet.id, colonists: lost });
  }
}

/** Step 13. Alternate Reality fleets remote-mine their own worlds before planetary mining. */
export function fleetRemoteMineAR(ctx: TurnContext): void {
  for (const fleet of orderedFleets(ctx.state)) {
    const waypoint = ensureWaypoint(fleet);
    if (waypoint.task.kind !== "remoteMine") continue;
    const player = playerByNum(ctx.state, fleet.owner);
    const planet = orbitingPlanet(ctx.state, fleet);
    if (!player || prtOf(player) !== "AR" || !planet || planet.owner !== fleet.owner) continue;
    remoteMine(ctx, fleet.id, planet.id);
  }
}

/** Step 19. Starbase docks refill fuel. Fuel generators add their yearly amount. */
export function fleetRefuel(ctx: TurnContext): void {
  for (const fleet of orderedFleets(ctx.state)) {
    const generated = fleet.tokens.reduce((sum, token) => sum + (specOf(ctx, token.designId)?.fuelGeneration ?? 0) * token.quantity, 0);
    if (generated > 0) fleet.fuel += generated;
    const planet = orbitingPlanet(ctx.state, fleet);
    if (planet && dockCapacity(ctx, planet) !== 0 && planet.owner !== null) {
      const relation = planet.owner === fleet.owner ? "friend" : playerByNum(ctx.state, fleet.owner)?.relations[String(planet.owner)];
      if (relation === "friend" || planet.owner === fleet.owner) fleet.fuel = fleetFuelCapacity(ctx, fleet);
    }
    clampFuel(ctx, fleet);
  }
}

/** Step 24. Waypoint-1 unload, colonize, load, merge, route, and remote mining. */
export function waypoint1(ctx: TurnContext): void {
  for (const fleet of orderedFleets(ctx.state)) {
    const waypoint = fleet.waypoints[0];
    if (!waypoint) continue;
    const planet = orbitingPlanet(ctx.state, fleet);
    if (waypoint.task.kind === "scrap") scrapFleet(ctx, fleet, false);
    else if (waypoint.task.kind === "transport" && planet) {
      applyTransport(ctx, fleet, planet, waypoint.task.ops, "both");
    } else if (waypoint.task.kind === "merge") {
      const targetId = waypoint.task.kind === "merge" ? waypoint.task.fleetId : "";
      const target = ctx.state.fleets.find((item) => item.id === targetId);
      if (target && target.owner === fleet.owner && target.x === fleet.x && target.y === fleet.y && target.id !== fleet.id) {
        mergeInto(ctx, target, fleet);
      }
    } else if (waypoint.task.kind === "remoteMine" && planet && planet.owner === null) {
      remoteMine(ctx, fleet.id, planet.id);
    }
  }
  colonizeAt(ctx, 0);
  resolveColonistDrops(ctx);
  dropEmptyFleets(ctx.state);
}

/** Step 28. Repair damaged ships. Inner Strength is not an LRT in this library, so the base rates stand. */
export function fleetRepair(ctx: TurnContext): void {
  for (const fleet of orderedFleets(ctx.state)) {
    const player = playerByNum(ctx.state, fleet.owner);
    if (!player) continue;
    const planet = orbitingPlanet(ctx.state, fleet);
    let rate: number = REPAIR.stopped;
    if (fleet.heading) rate = REPAIR.moving;
    else if (planet && planet.owner === fleet.owner) rate = REPAIR.ownPlanet;
    else if (planet) rate = REPAIR.orbiting;
    if (planet && planet.owner === fleet.owner && planet.starbase) {
      rate += specOf(ctx, planet.starbase.designId)?.utility.repairBonus ?? 0;
      rate += REPAIR.starbase;
    }
    const bonus = fleet.tokens.reduce((best, token) => Math.max(best, specOf(ctx, token.designId)?.utility.repairBonus ?? 0), 0);
    rate += bonus;
    for (const token of fleet.tokens) {
      if (token.damagedQuantity <= 0 && token.damagePerShip <= 0) continue;
      const armor = Math.max(1, specOf(ctx, token.designId)?.armor ?? 1);
      const healed = Math.max(1, Math.trunc(armor * rate));
      token.damagePerShip = Math.max(0, token.damagePerShip - healed);
      if (token.damagePerShip === 0) token.damagedQuantity = 0;
    }
  }
  for (const fleet of orderedFleets(ctx.state)) {
    if (fleet.idleTurns === 1 && fleet.waypoints.length <= 1) {
      emit(ctx, "fleetIdle", [fleet.owner], { fleetId: fleet.id, idleTurns: fleet.idleTurns });
    }
  }
  void lrtsOf;
}

function remoteMine(ctx: TurnContext, fleetId: string, planetId: string): void {
  const fleet = ctx.state.fleets.find((item) => item.id === fleetId);
  const planet = ctx.state.planets.find((item) => item.id === planetId);
  if (!fleet || !planet) return;
  const mines = fleetMiningRate(ctx, fleet);
  if (mines <= 0) {
    emit(ctx, "remoteMineSkipped", [fleet.owner], { fleetId, reason: "noMiners" });
    return;
  }
  const economy = ctx.rules.gameConfig.economy;
  for (const mineral of MINERALS) {
    const conc = homeworldConc(planet, mineral, economy);
    planet.surface[mineral] += miningOutput(conc, mines, REMOTE_MINE_OUTPUT);
    planet.mineYears[mineral] += mines;
    const next = depleteConcentration(planet.conc[mineral], planet.mineYears[mineral], economy);
    planet.conc[mineral] = next.conc;
    planet.mineYears[mineral] = next.mineYears;
  }
  emit(ctx, "remoteMined", [fleet.owner], { fleetId, planetId, mines });
}
