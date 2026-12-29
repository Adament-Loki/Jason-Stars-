import type { FleetState, PlanetState, PlayerState } from "@jason-stars/contracts";
import { emit, type TurnContext } from "../context.js";
import { isEnemy } from "../combat.js";
import { defenseCap, planetHab } from "../formulas/economy.js";
import { designById, orbitingPlanet, orderedFleets, playerByNum, turnRng } from "../fleets.js";
import { ilHardToAttack, livesOnStarbases, noConventionalBombs } from "../race-rules.js";

type BombLoad = {
  killRate: number;
  minKillRate: number;
  structureDestroyRate: number;
  unterraformRate: number;
  smart: boolean;
  quantity: number;
};

/** Step 22. Bombers over enemy planets kill colonists, wreck installations, and undo terraforming. */
export function fleetBomb(ctx: TurnContext): void {
  const planets = [...ctx.state.planets].sort((left, right) => left.id.localeCompare(right.id));
  for (const planet of planets) {
    if (planet.owner === null || planet.population <= 0) continue;
    const bombers = orderedFleets(ctx.state).filter((fleet) => {
      const here = orbitingPlanet(ctx.state, fleet);
      return here?.id === planet.id && fleet.owner !== planet.owner && isEnemy(ctx.state, fleet.owner, planet.owner ?? 0);
    });
    const owners = [...new Set(bombers.map((fleet) => fleet.owner))].sort((a, b) => a - b);
    for (const owner of owners) {
      if (planet.population <= 0) break;
      bombPlayer(ctx, planet, owner, bombers.filter((fleet) => fleet.owner === owner));
    }
    if (planet.population <= 0) emptyPlanet(ctx, planet);
  }
}

function bombPlayer(ctx: TurnContext, planet: PlanetState, owner: number, fleets: readonly FleetState[]): void {
  const attacker = playerByNum(ctx.state, owner);
  const defender = planet.owner === null ? undefined : playerByNum(ctx.state, planet.owner);
  if (!attacker || !defender) return;
  const loads = fleets.flatMap((fleet) => bombsOf(ctx, fleet, attacker));
  if (loads.length === 0) return;
  const economy = ctx.rules.gameConfig.economy;
  const coverage = defenseCoverage(ctx, planet, defender);
  const survival = 1 - coverage.normal;
  let normalRate = 0;
  let floor = 0;
  let structureRate = 0;
  let smartSurvival = 1;
  let retro = 0;
  let bombers = 0;
  for (const bomb of loads) {
    bombers += bomb.quantity;
    if (bomb.smart) {
      const stay = 1 - bomb.killRate / 100;
      for (let index = 0; index < bomb.quantity; index += 1) smartSurvival *= stay;
    } else if (bomb.unterraformRate > 0 && bomb.killRate <= 0) {
      retro += bomb.unterraformRate * bomb.quantity;
    } else {
      normalRate += bomb.killRate * 10 * bomb.quantity;
      floor += bomb.minKillRate * bomb.quantity;
      structureRate += bomb.structureDestroyRate * bomb.quantity;
    }
  }
  const hard = ilHardToAttack(defender) ? economy.ilBombKillFactor : 1;
  const smartRate = Math.round((1 - smartSurvival) * 1000 * (1 - coverage.smart) * hard);
  const rate = Math.round(normalRate * survival * hard);
  floor = Math.round(floor * survival * hard);
  const structures = Math.round(structureRate * (1 - coverage.normal / 2));
  const destroyed = destroyInstallations(ctx, planet, owner, structures);
  const killed = killColonists(ctx, planet, owner, smartRate, rate, floor);
  retro -= Math.trunc(retro * coverage.normal / 2);
  const unterraform = applyRetro(planet, Math.min(retro, 500));
  planet.bombedThisYear = true;
  emit(ctx, "bombed", [owner, defender.num], {
    planetId: planet.id,
    player: owner,
    bombers,
    colonistsKilled: killed,
    minesDestroyed: destroyed.mines,
    factoriesDestroyed: destroyed.factories,
    defensesDestroyed: destroyed.defenses,
    unterraform,
  });
}

function bombsOf(ctx: TurnContext, fleet: FleetState, player: PlayerState): BombLoad[] {
  const banned = noConventionalBombs(player);
  const loads: BombLoad[] = [];
  for (const token of fleet.tokens) {
    const design = designById(ctx.state, token.designId);
    if (!design) continue;
    for (const slot of design.slots) {
      if (!slot.partId || slot.quantity <= 0) continue;
      const part = ctx.rules.registry.parts.get(slot.partId);
      if (!part || part.category !== "Bomb") continue;
      const smart = part.stats.smart === true;
      const killRate = numberStat(part.stats.killRate);
      const unterraformRate = numberStat(part.stats.unterraformRate);
      if (banned && !smart && unterraformRate <= 0) continue;
      loads.push({
        killRate,
        minKillRate: numberStat(part.stats.minKillRate),
        structureDestroyRate: numberStat(part.stats.structureDestroyRate),
        unterraformRate,
        smart,
        quantity: slot.quantity * token.quantity,
      });
    }
  }
  return loads;
}

function defenseCoverage(ctx: TurnContext, planet: PlanetState, defender: PlayerState): { normal: number; smart: number } {
  const economy = ctx.rules.gameConfig.economy;
  const hab = Math.max(0, planetHab(defender, planet));
  const cap = defenseCap(hab, economy);
  const count = Math.max(0, Math.min(cap, planet.defenses));
  const part = ctx.rules.registry.parts.get("laser-battery");
  const coverage = typeof part?.stats.defenseCoverage === "number" ? part.stats.defenseCoverage : economy.basicDefenseCoverage;
  const stay = 1 - coverage / 100;
  const staySmart = 1 - (coverage / 100) * economy.smartDefenseCoverageFactor;
  return { normal: 1 - stacked(stay, count), smart: 1 - stacked(staySmart, count) };
}

function stacked(stay: number, count: number): number {
  let blocked = 1;
  for (let index = 0; index < count; index += 1) blocked *= stay;
  return blocked;
}

function destroyInstallations(
  ctx: TurnContext,
  planet: PlanetState,
  owner: number,
  structures: number,
): { mines: number; factories: number; defenses: number } {
  const total = planet.mines + planet.factories + planet.defenses;
  if (total <= 0 || structures <= 0) return { mines: 0, factories: 0, defenses: 0 };
  const rng = turnRng(ctx.state, `bomb-install:${planet.id}:${owner}`);
  const share = (count: number): number => {
    const product = count * structures;
    let killed = Math.trunc(product / total);
    const remainder = product % total;
    if (remainder > 0 && Math.floor(rng() * total) < remainder) killed += 1;
    return Math.min(count, killed);
  };
  const factories = share(planet.factories);
  const defenses = share(planet.defenses);
  const mines = Math.min(planet.mines, Math.max(0, structures - factories - defenses));
  planet.factories -= factories;
  planet.defenses -= defenses;
  planet.mines -= mines;
  return { mines, factories, defenses };
}

function killColonists(
  ctx: TurnContext,
  planet: PlanetState,
  owner: number,
  smartRate: number,
  rate: number,
  floor: number,
): number {
  const population = planet.population;
  if (population <= 0) return 0;
  const smartKilled = Math.min(Math.max(0, population - 1), Math.trunc(population * smartRate / 1000));
  const product = (population - smartKilled) * rate;
  let killed = Math.trunc(product / 1000);
  const remainder = product % 1000;
  const rng = turnRng(ctx.state, `bomb-kill:${planet.id}:${owner}`);
  if (remainder > 0 && Math.floor(rng() * 1000) <= remainder) killed += 1;
  killed += smartKilled;
  if (rate > 0) killed = Math.max(1, killed);
  const total = Math.min(population, Math.max(killed, floor));
  planet.population -= total;
  return total;
}

function applyRetro(planet: PlanetState, amount: number): { grav: number; temp: number; rad: number } {
  const delta = { grav: 0, temp: 0, rad: 0 };
  if (amount <= 0) return delta;
  for (const axis of ["grav", "temp", "rad"] as const) {
    const diff = planet.baseEnv[axis] - planet.env[axis];
    const step = Math.max(-amount, Math.min(amount, diff));
    planet.env[axis] += step;
    delta[axis] = step;
  }
  planet.terraformedDelta = {
    grav: planet.env.grav - planet.baseEnv.grav,
    temp: planet.env.temp - planet.baseEnv.temp,
    rad: planet.env.rad - planet.baseEnv.rad,
  };
  return delta;
}

function emptyPlanet(ctx: TurnContext, planet: PlanetState): void {
  const owner = planet.owner;
  planet.population = 0;
  const defender = owner === null ? undefined : playerByNum(ctx.state, owner);
  if (defender && livesOnStarbases(defender) && planet.starbase) return;
  planet.owner = null;
  planet.starbase = null;
  if (owner !== null) emit(ctx, "planetLost", [owner], { planetId: planet.id, reason: "bombed" });
}

function numberStat(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
