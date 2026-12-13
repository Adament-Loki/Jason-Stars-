import type { RandomEventSettings } from "@jason-stars/contracts";
import type { EventsConfig } from "./config.js";
import { rateValue } from "./rates.js";

/** Points banked on the first colonization of a world. A later landing does not roll. */
export function rollArtifact(input: {
  firstColonization: boolean;
  nextLevelCost: number;
  rng: () => number;
  settings: RandomEventSettings;
  config: EventsConfig;
}): number {
  if (!input.firstColonization) return 0;
  const rules = input.config.artifactDiscovery;
  const chance = rateValue(rules.chance, input.settings.rates.artifactDiscovery);
  if (input.rng() >= chance) return 0;
  return Math.max(rules.minPoints, Math.floor(input.nextLevelCost * rules.pointsFractionOfNextLevel));
}
