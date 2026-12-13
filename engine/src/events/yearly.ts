import type { RandomEventSettings } from "@jason-stars/contracts";
import type { EventsConfig } from "./config.js";
import { rateValue } from "./rates.js";

export type YearlyWorld = { owned: boolean; colonizedYear: number | null; colonists: number };

/** The comet's yearly chance. The strike effect itself is not applied here. */
export function cometDue(input: {
  year: number;
  startYear: number;
  rng: () => number;
  settings: RandomEventSettings;
  config: EventsConfig;
}): boolean {
  const rules = input.config.cometStrike;
  if (input.year < input.startYear + rules.firstYearOffset) return false;
  return input.rng() < rateValue(rules.perYear, input.settings.rates.cometStrike);
}

/** A young owned world is spared. */
export function cometTargetEligible(world: YearlyWorld, year: number, config: EventsConfig): boolean {
  if (!world.owned || world.colonizedYear === null) return true;
  return year >= world.colonizedYear + config.cometStrike.ownedSafeYears;
}

/** The planetary-change yearly chance. The habitability shift is not applied here. */
export function planetaryChangeDue(input: {
  year: number;
  rng: () => number;
  settings: RandomEventSettings;
  config: EventsConfig;
}): boolean {
  return input.rng() < rateValue(input.config.planetaryChange.perYear, input.settings.rates.planetaryChange);
}

/** A young owned world is spared, and so is a world above the colonist cap. */
export function planetaryTargetEligible(world: YearlyWorld, year: number, config: EventsConfig): boolean {
  if (world.colonists > config.planetaryChange.safeColonistCap) return false;
  if (!world.owned || world.colonizedYear === null) return true;
  return year >= world.colonizedYear + config.planetaryChange.ownedSafeYears;
}
