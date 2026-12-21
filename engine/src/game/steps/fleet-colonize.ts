import type { Field } from "../../research/fields.js";
import { FIELDS } from "../../research/fields.js";
import { levelCost } from "../../research/costs.js";
import { researchProfileFromRace } from "../../research/profile.js";
import { raceFromJson } from "../../race/race.js";
import { defaultEventsConfig } from "../../events/config.js";
import { rollArtifact } from "../../events/artifacts.js";
import { emit, type TurnContext } from "../context.js";
import { lrtsOf, prtOf, researchSlowTech } from "../race-rules.js";
import { isEnemy } from "../combat.js";
import {
  colonizerReady,
  scrapFleet,
} from "./fleet-tasks.js";
import {
  dropEmptyFleets,
  ensureWaypoint,
  orbitingPlanet,
  orderedFleets,
  playerByNum,
  turnRng,
} from "../fleets.js";
import { resolveColonistDrops } from "./invade.js";

/** Steps 5 and 24. Colonize an unowned world. Dropping colonists on an enemy world is an invasion. */
export function fleetColonize(ctx: TurnContext): void {
  colonizeWaypoint(ctx, 0);
  resolveColonistDrops(ctx);
}

export function colonizeWaypoint(ctx: TurnContext, index: number): void {
  for (const fleet of orderedFleets(ctx.state)) {
    const waypoint = index === 0 ? ensureWaypoint(fleet) : fleet.waypoints[index];
    if (!waypoint || waypoint.task.kind !== "colonize") continue;
    const planet = orbitingPlanet(ctx.state, fleet);
    const player = playerByNum(ctx.state, fleet.owner);
    if (!planet || !player) {
      emit(ctx, "colonizeSkipped", [fleet.owner], { fleetId: fleet.id, reason: "notOrbiting" });
      waypoint.task = { kind: "none" };
      continue;
    }
    if (planet.owner !== null) {
      if (planet.owner !== fleet.owner && isEnemy(ctx.state, fleet.owner, planet.owner) && colonizerReady(ctx, fleet)) {
        ctx.drops.push({
          planetId: planet.id,
          attacker: fleet.owner,
          colonists: fleet.cargo.colonists,
          fleetId: fleet.id,
          colonize: true,
        });
        fleet.cargo.colonists = 0;
        waypoint.task = { kind: "none" };
        continue;
      }
      emit(ctx, "colonizeSkipped", [fleet.owner], { fleetId: fleet.id, planetId: planet.id, reason: "owned" });
      waypoint.task = { kind: "none" };
      continue;
    }
    if (!colonizerReady(ctx, fleet)) {
      emit(ctx, "colonizeSkipped", [fleet.owner], { fleetId: fleet.id, planetId: planet.id, reason: "noColonists" });
      waypoint.task = { kind: "none" };
      continue;
    }
    const first = planet.settledYear === null;
    planet.owner = fleet.owner;
    planet.population = fleet.cargo.colonists;
    planet.settledYear = ctx.state.year;
    fleet.cargo.colonists = 0;
    scrapFleet(ctx, fleet, true);
    if (first) bankArtifact(ctx, player.num, planet.id);
  }
  dropEmptyFleets(ctx.state);
}

function bankArtifact(ctx: TurnContext, playerNum: number, planetId: string): void {
  const player = playerByNum(ctx.state, playerNum);
  if (!player) return;
  const field = lowestField(player.research.level);
  const next = (player.research.level[field] ?? 0) + 1;
  const race = raceFromJson(player.race);
  const profile = researchProfileFromRace({
    prt: prtOf(player),
    lrts: lrtsOf(player),
    rates: race.rates,
    tech: race.tech,
    ...(race.rates8 ? { rates8: race.rates8 } : {}),
    ...(race.tech8 ? { tech8: race.tech8 } : {}),
    name: race.name,
  }, ctx.rules.registry.config);
  const factor = profile.ok ? profile.profile.factors[field] ?? 1 : 1;
  const total = FIELDS.reduce((sum, item) => sum + (player.research.level[item] ?? 0), 0);
  let nextCost = 500;
  try {
    nextCost = levelCost({
      costs: ctx.rules.registry.costs,
      config: ctx.rules.registry.config,
      nextLevel: next,
      totalLevels: total,
      factor,
      slowTech: researchSlowTech(player, ctx.state.slowTech),
    });
  } catch {
    nextCost = 500;
  }
  const points = rollArtifact({
    firstColonization: true,
    nextLevelCost: nextCost,
    rng: turnRng(ctx.state, `artifact:${planetId}:${playerNum}`),
    settings: ctx.state.randomEvents,
    config: defaultEventsConfig,
  });
  if (points <= 0) return;
  player.research.progress[field] = (player.research.progress[field] ?? 0) + points;
  emit(ctx, "artifactFound", [playerNum], { planetId, field, points });
}

function lowestField(levels: Record<string, number>): Field {
  let best: Field = "energy";
  for (const field of FIELDS) {
    if ((levels[field] ?? 0) < (levels[best] ?? 0)) best = field;
  }
  return best;
}
