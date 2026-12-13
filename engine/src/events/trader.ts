import type { RandomEventSettings } from "@jason-stars/contracts";
import type { EventsConfig } from "./config.js";
import { rateValue } from "./rates.js";

/**
 * Whether a Mystery Trader appears this year. This does not build a trader fleet.
 * The 1-in-N table is indexed by decade after the first eligible year.
 * A year at the cap still spends its roll.
 */
export function mysteryTraderSpawns(input: {
  year: number;
  startYear: number;
  tradersAlive: number;
  rng: () => number;
  settings: RandomEventSettings;
  config: EventsConfig;
}): boolean {
  const rules = input.config.mysteryTrader;
  if (input.year < input.startYear + rules.firstSpawnYearOffset) return false;
  if (rules.evenYearsOnly && input.year % 2 !== 0) return false;
  const elapsed = input.year - (input.startYear + rules.firstSpawnYearOffset);
  const decade = Math.max(0, Math.floor(elapsed / 10));
  const denominator = rules.spawnN[Math.min(decade, rules.spawnN.length - 1)] ?? 1;
  const chance = rateValue(rules.spawnMultiplier, input.settings.rates.mysteryTrader) / denominator;
  const hit = input.rng() < chance;
  const cap = rateValue(rules.maxTraders, input.settings.rates.mysteryTrader);
  return hit && input.tradersAlive < cap;
}
