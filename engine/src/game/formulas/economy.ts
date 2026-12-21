import type { GameEconomy, Minerals, PlanetState, PlayerState } from "@jason-stars/contracts";
import { effectiveHabitability, growPopulation, maxPopulation, populationModifiers } from "../../race/growth.js";
import { planetHabitability } from "../../race/hab.js";
import { raceFromJson } from "../../race/race.js";
import {
  buildsInstallations,
  livesOnStarbases,
  raceNumber,
  resourceHabFloor,
  starbaseGrowthBonus,
} from "../race-rules.js";

export type Cost = { resources: number; ironium: number; boranium: number; germanium: number };

export const ZERO_COST: Cost = { resources: 0, ironium: 0, boranium: 0, germanium: 0 };

/** craig-stars mining: concentration × mines × mine output / 1000, truncated. */
export function miningOutput(conc: number, mines: number, mineOutput: number): number {
  return Math.trunc((conc * mines * mineOutput) / 1000);
}

export function homeworldConc(planet: PlanetState, mineral: keyof Minerals, economy: GameEconomy): number {
  const conc = planet.conc[mineral];
  if (planet.homeworld && planet.owner !== null) return Math.max(conc, economy.homeworldConcFloor);
  return conc;
}

export function depleteConcentration(conc: number, mineYears: number, economy: GameEconomy): { conc: number; mineYears: number } {
  const floor = economy.minMineralConcentration;
  const safe = Math.max(conc, floor);
  const rollover = Math.trunc(economy.mineralDecayFactor / (safe * safe));
  if (rollover <= 0 || mineYears <= rollover) return { conc, mineYears };
  const next = Math.max(conc - Math.trunc(mineYears / rollover), floor);
  if (next === floor) return { conc: next, mineYears: 0 };
  return { conc: next, mineYears: mineYears % rollover };
}

export function roundTo100(value: number): number {
  return Math.floor(value / 100) * 100;
}

export function productivePopulation(pop: number, maxPop: number, economy: GameEconomy): number {
  const over = pop + Math.max(0, pop - maxPop) * economy.overcrowdResourcePenalty;
  const cap = maxPop * (1 + economy.overcrowdResourceMax);
  return roundTo100(Math.min(cap, over));
}

export function maxInstallations(per10k: number, population: number): number {
  return Math.max(1, Math.trunc((population * per10k) / 10000));
}

export function planetHab(player: PlayerState, planet: PlanetState): number {
  const race = raceFromJson(player.race);
  return planetHabitability(race, [planet.env.grav, planet.env.temp, planet.env.rad]);
}

export function planetMaxPopulation(player: PlayerState, planet: PlanetState, starbasePop: number, economy: GameEconomy): number {
  if (livesOnStarbases(player)) return planet.starbase ? starbasePop : 0;
  const race = raceFromJson(player.race);
  const factors = populationModifiers(race);
  const hab = planetHab(player, planet);
  const base = maxPopulation(hab, factors.maxPopNum, factors.maxPopDen);
  if (economy.baseMaxPopulation === 1_000_000) return base;
  const scaled = Math.trunc((base * economy.baseMaxPopulation) / 1_000_000);
  return scaled;
}

export function resourcesPerYear(player: PlayerState, planet: PlanetState, maxPop: number, economy: GameEconomy): number {
  const productive = productivePopulation(planet.population, maxPop, economy);
  const installationPop = Math.min(planet.population, Math.max(0, maxPop));
  let resources = 0;
  if (livesOnStarbases(player)) {
    const hab = Math.max(planetHab(player, planet), resourceHabFloor(player, economy));
    const energy = Math.max(1, player.research.level.energy);
    const efficiency = Math.max(1, raceNumber(player, "ar_res", 10));
    resources = Math.ceil((hab / 100) * Math.sqrt((productive * energy) / efficiency));
  } else {
    const col = Math.max(1, raceNumber(player, "col", 10));
    const fout = raceNumber(player, "fout", 10);
    const fop = raceNumber(player, "fop", 10);
    const fromPop = Math.trunc(productive / (col * 100));
    const maxFactories = maxInstallations(fop, installationPop);
    const fromFactories = Math.ceil((Math.min(planet.factories, maxFactories) * fout) / 10);
    resources = fromPop + fromFactories;
  }
  if (productive > 0) resources = Math.max(1, resources);
  return resources;
}

export function operableMines(player: PlayerState, planet: PlanetState, maxPop: number): number {
  if (!buildsInstallations(player)) return 0;
  const installationPop = Math.min(planet.population, Math.max(0, maxPop));
  const cap = maxInstallations(raceNumber(player, "mop", 10), installationPop);
  return Math.min(planet.mines, cap);
}

export function researchShare(resources: number, budgetPct: number): number {
  return Math.round((resources * budgetPct) / 100);
}

export function nextPopulation(player: PlayerState, planet: PlanetState, maxPop: number, economy: GameEconomy): number {
  if (planet.population <= 0) return 0;
  const race = raceFromJson(player.race);
  const hab = livesOnStarbases(player) ? 100 : effectiveHabitability(planetHab(player, planet));
  if (!livesOnStarbases(player) && planetHab(player, planet) < 0) {
    return growPopulation(planet.population, maxPop, race.growth, planetHab(player, planet), 1, 1);
  }
  if (maxPop > 0 && planet.population > maxPop) {
    const capacity = planet.population / maxPop;
    const dieoff = Math.min(economy.overcrowdDieoffRateMax, Math.max(0, (capacity - 1) * economy.overcrowdDieoffRate));
    return Math.max(0, planet.population - Math.round(planet.population * dieoff));
  }
  const factors = populationModifiers(race);
  let next = growPopulation(planet.population, maxPop, race.growth, hab, factors.growthNum, factors.growthDen);
  const bonus = starbaseGrowthBonus(player, economy);
  if (bonus > 0 && planet.starbase && planetHab(player, planet) === 100) {
    next = Math.min(maxPop, next + Math.trunc(next * bonus));
  }
  return next;
}

export function allocatePartial(cost: Cost, funds: Cost): Cost {
  const perc = (need: number, have: number) => (need > 0 ? Math.min(1, have / need) : 1);
  const minPerc = Math.min(
    perc(cost.ironium, funds.ironium),
    perc(cost.boranium, funds.boranium),
    perc(cost.germanium, funds.germanium),
    perc(cost.resources, funds.resources),
  );
  return {
    ironium: Math.trunc(cost.ironium * minPerc),
    boranium: Math.trunc(cost.boranium * minPerc),
    germanium: Math.trunc(cost.germanium * minPerc),
    resources: Math.trunc(cost.resources * minPerc),
  };
}

export function scaleCost(cost: Cost, factor: number): Cost {
  return {
    resources: Math.trunc(cost.resources * factor),
    ironium: Math.trunc(cost.ironium * factor),
    boranium: Math.trunc(cost.boranium * factor),
    germanium: Math.trunc(cost.germanium * factor),
  };
}

export function defenseCap(hab: number, economy: GameEconomy): number {
  const raw = economy.defensesPerHab * Math.max(0, hab);
  return Math.min(economy.defensesMax, Math.max(economy.defensesMin, raw));
}
