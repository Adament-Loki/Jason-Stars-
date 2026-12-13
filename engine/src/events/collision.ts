import type { RandomEventSettings } from "@jason-stars/contracts";
import type { EventsConfig } from "./config.js";
import { rateValue } from "./rates.js";

export type CollisionWorld = {
  id: string;
  owned: boolean;
  colonizedYear: number | null;
  population: number;
  isAR: boolean;
  factories: number;
  mines: number;
  defenses: number;
  surface: { ironium: number; boranium: number; germanium: number };
  concentration: { ironium: number; boranium: number; germanium: number };
};

const MINERALS = ["ironium", "boranium", "germanium"] as const;

export function collisionDue(input: {
  year: number;
  startYear: number;
  rng: () => number;
  settings: RandomEventSettings;
  config: EventsConfig;
}): boolean {
  const rules = input.config.asteroidCollision;
  if (input.year < input.startYear + rules.firstYearOffset) return false;
  return input.rng() < rateValue(rules.perYear, input.settings.rates.asteroidCollision);
}

export function eligibleCollisionWorlds(worlds: readonly CollisionWorld[], year: number, config: EventsConfig): CollisionWorld[] {
  const safe = config.asteroidCollision.ownedSafeYears;
  return worlds.filter((world) => {
    if (!world.owned || world.colonizedYear === null) return true;
    return year >= world.colonizedYear + safe;
  });
}

/** Prefer an owned world by ownedTargetShare when both lists have someone. */
export function pickCollisionTarget(worlds: readonly CollisionWorld[], rng: () => number, config: EventsConfig): CollisionWorld | null {
  const owned = worlds.filter((world) => world.owned);
  const other = worlds.filter((world) => !world.owned);
  const pool = owned.length > 0 && other.length > 0 && rng() < config.asteroidCollision.ownedTargetShare ? owned : owned.length > 0 && other.length === 0 ? owned : other.length > 0 ? other : owned;
  if (pool.length === 0) return null;
  const index = Math.floor(rng() * pool.length);
  return pool[index] ?? null;
}

export function scheduleCollision(planetId: string, year: number, config: EventsConfig): { planetId: string; scheduledYear: number; impactYear: number } {
  return { planetId, scheduledYear: year, impactYear: year + config.asteroidCollision.warnYears };
}

/** Apply the impact. Surface minerals are not capped. Concentration stops at the config cap. An AR world loses no colonists and spends no population roll. */
export function applyCollision(world: CollisionWorld, rng: () => number, config: EventsConfig): CollisionWorld {
  const rules = config.asteroidCollision;
  const next: CollisionWorld = {
    ...world,
    surface: { ...world.surface },
    concentration: { ...world.concentration },
  };
  if (!world.isAR) next.population = losePercent(world.population, drawInt(rng, rules.popLossPct[0], rules.popLossPct[1]));
  next.factories = losePercent(world.factories, drawInt(rng, rules.factoryLossPct[0], rules.factoryLossPct[1]));
  next.mines = losePercent(world.mines, drawInt(rng, rules.mineLossPct[0], rules.mineLossPct[1]));
  next.defenses = losePercent(world.defenses, drawInt(rng, rules.defenseLossPct[0], rules.defenseLossPct[1]));
  for (const mineral of MINERALS) {
    next.surface[mineral] = world.surface[mineral] + drawInt(rng, rules.surfaceKtEachMineral[0], rules.surfaceKtEachMineral[1]);
    next.concentration[mineral] = Math.min(rules.concentrationCap, world.concentration[mineral] + drawInt(rng, rules.concentration.points[0], rules.concentration.points[1]));
  }
  return next;
}

function losePercent(amount: number, percent: number): number {
  return amount - Math.floor((amount * percent) / 100);
}

function drawInt(rng: () => number, lo: number, hi: number): number {
  return lo + Math.floor(rng() * (hi - lo + 1));
}
