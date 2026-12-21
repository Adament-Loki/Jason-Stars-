import type { PlanetState } from "@jason-stars/contracts";
import { emit, type TurnContext } from "../context.js";
import { defenseCap, planetHab } from "../formulas/economy.js";
import { dropEmptyFleets, fleetById, playerByNum } from "../fleets.js";
import { ilHardToAttack, livesOnStarbases, wmColonistsAttack } from "../race-rules.js";
import { scrapFleet } from "./fleet-tasks.js";

/** Ground combat for colonists dropped on an owned world. */
export function resolveColonistDrops(ctx: TurnContext): void {
  const drops = ctx.drops.splice(0, ctx.drops.length);
  const byPlanet = new Map<string, typeof drops>();
  for (const drop of drops) {
    if (drop.colonists <= 0) continue;
    const list = byPlanet.get(drop.planetId) ?? [];
    list.push(drop);
    byPlanet.set(drop.planetId, list);
  }
  for (const planetId of [...byPlanet.keys()].sort()) {
    const planet = ctx.state.planets.find((item) => item.id === planetId);
    const group = byPlanet.get(planetId);
    if (!planet || !group) continue;
    invadePlanet(ctx, planet, group);
  }
  dropEmptyFleets(ctx.state);
}

function invadePlanet(
  ctx: TurnContext,
  planet: PlanetState,
  drops: { planetId: string; attacker: number; colonists: number; fleetId: string; colonize: boolean }[],
): void {
  if (planet.owner === null || planet.population <= 0) {
    settleEmpty(ctx, planet, drops);
    return;
  }
  const defender = playerByNum(ctx.state, planet.owner);
  const economy = ctx.rules.gameConfig.economy;
  const coverage = defenseCoverage(ctx, planet, defender);
  const survival = 1 - coverage * economy.invasionDefenseCoverageFactor;
  const defendersKt = Math.trunc(planet.population / 100);
  const defendBonus = defender && ilHardToAttack(defender) ? economy.ilInvasionDefendBonus : 1;
  const defensePower = Math.trunc(defendersKt * defendBonus);
  const attackers = new Map<number, { colonists: number; fleetIds: string[]; colonize: boolean }>();
  for (const drop of drops) {
    const row = attackers.get(drop.attacker) ?? { colonists: 0, fleetIds: [], colonize: false };
    row.colonists += drop.colonists;
    row.fleetIds.push(drop.fleetId);
    row.colonize = row.colonize || drop.colonize;
    attackers.set(drop.attacker, row);
  }
  const rows = [...attackers.entries()].sort((left, right) => left[0] - right[0]).map(([owner, row]) => {
    const player = playerByNum(ctx.state, owner);
    const attackBonus = player && wmColonistsAttack(player) ? economy.wmInvasionAttackBonus : 1;
    const power = player && livesOnStarbases(player)
      ? 0
      : Math.trunc(Math.trunc(row.colonists / 100) * attackBonus * survival);
    return { owner, ...row, power };
  });
  let total = 0;
  let strongest = 0;
  let second = 0;
  let winner = -1;
  let tied = false;
  rows.forEach((row, index) => {
    total += row.power;
    if (winner === -1 || row.power > strongest) {
      second = strongest;
      strongest = row.power;
      winner = index;
      tied = false;
    } else if (row.power === strongest) {
      second = row.power;
      tied = true;
    } else if (row.power > second) {
      second = row.power;
    }
  });
  const defenderWins = defensePower > total;
  let remainingDefenders = defendersKt;
  let remainingAttackers = 0;
  if (defenderWins) {
    remainingDefenders = defensePower > 0 ? defendersKt - Math.trunc(defendersKt * total / defensePower) : defendersKt;
  } else if (!tied && winner >= 0) {
    const chosen = rows[winner];
    remainingAttackers = chosen ? Math.trunc(chosen.colonists / 100) : 0;
    if (total > 0) remainingAttackers = Math.trunc(remainingAttackers * (total - defensePower) / total);
    if (strongest > 0) remainingAttackers = Math.trunc(remainingAttackers * (strongest - second) / strongest);
    remainingAttackers = Math.max(1, remainingAttackers);
    remainingDefenders = 0;
  } else {
    remainingDefenders = 0;
  }
  const previousOwner = planet.owner;
  if (defenderWins) {
    planet.population = remainingDefenders * 100;
  } else if (!tied && winner >= 0) {
    const chosen = rows[winner];
    planet.owner = chosen?.owner ?? planet.owner;
    planet.population = remainingAttackers * 100;
    planet.settledYear = ctx.state.year;
  } else {
    planet.owner = null;
    planet.population = 0;
    planet.starbase = null;
  }
  for (const row of rows) {
    const success = !defenderWins && !tied && rows[winner]?.owner === row.owner;
    emit(ctx, "invaded", previousOwner === null ? [row.owner] : [row.owner, previousOwner], {
      planetId: planet.id,
      attacker: row.owner,
      colonists: row.colonists,
      successful: success,
      remainingAttackers: success ? remainingAttackers * 100 : 0,
      remainingDefenders: defenderWins ? remainingDefenders * 100 : 0,
    });
    if (success && row.colonize) {
      for (const fleetId of row.fleetIds) {
        const fleet = fleetById(ctx.state, fleetId);
        if (fleet) scrapFleet(ctx, fleet, true);
      }
    }
  }
  if (previousOwner !== null && planet.owner !== previousOwner) {
    emit(ctx, "planetLost", [previousOwner], { planetId: planet.id, reason: "invaded" });
  }
}

function settleEmpty(
  ctx: TurnContext,
  planet: PlanetState,
  drops: { attacker: number; colonists: number; fleetId: string; colonize: boolean }[],
): void {
  const totals = new Map<number, { colonists: number; fleetIds: string[]; colonize: boolean }>();
  for (const drop of drops) {
    const row = totals.get(drop.attacker) ?? { colonists: 0, fleetIds: [], colonize: false };
    row.colonists += drop.colonists;
    row.fleetIds.push(drop.fleetId);
    row.colonize = row.colonize || drop.colonize;
    totals.set(drop.attacker, row);
  }
  const ranked = [...totals.entries()].sort((left, right) => right[1].colonists - left[1].colonists || left[0] - right[0]);
  const winner = ranked[0];
  if (!winner || (ranked[1] && ranked[1][1].colonists === winner[1].colonists)) {
    planet.owner = null;
    planet.population = 0;
    return;
  }
  planet.owner = winner[0];
  planet.population = winner[1].colonists;
  planet.settledYear = ctx.state.year;
  emit(ctx, "invaded", [winner[0]], { planetId: planet.id, attacker: winner[0], colonists: winner[1].colonists, successful: true });
  if (winner[1].colonize) {
    for (const fleetId of winner[1].fleetIds) {
      const fleet = fleetById(ctx.state, fleetId);
      if (fleet) scrapFleet(ctx, fleet, true);
    }
  }
}

function defenseCoverage(ctx: TurnContext, planet: PlanetState, defender: ReturnType<typeof playerByNum>): number {
  if (!defender) return 0;
  const economy = ctx.rules.gameConfig.economy;
  const cap = defenseCap(Math.max(0, planetHab(defender, planet)), economy);
  const count = Math.max(0, Math.min(cap, planet.defenses));
  const part = ctx.rules.registry.parts.get("laser-battery");
  const coverage = typeof part?.stats.defenseCoverage === "number" ? part.stats.defenseCoverage : economy.basicDefenseCoverage;
  let blocked = 1;
  const stay = 1 - coverage / 100;
  for (let index = 0; index < count; index += 1) blocked *= stay;
  return 1 - blocked;
}
