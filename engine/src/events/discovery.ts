import type { RandomEventSettings } from "@jason-stars/contracts";
import type { EventsConfig } from "./config.js";
import { rateValue } from "./rates.js";

export type MineralStock = {
  owned: boolean;
  surface: { ironium: number; boranium: number; germanium: number };
  concentration: { ironium: number; boranium: number; germanium: number };
};

const MINERALS = ["ironium", "boranium", "germanium"] as const;

/** One roll per owned planet. Unowned planets are not rolled. A hit adds one mineral. Concentration stops at the cap, and surface still grows. */
export function discoverMineral(input: {
  world: MineralStock;
  year: number;
  startYear: number;
  rng: () => number;
  settings: RandomEventSettings;
  config: EventsConfig;
}): MineralStock | null {
  const rules = input.config.mineralDiscovery;
  if (!input.world.owned || input.year < input.startYear + rules.firstYearOffset) return null;
  if (input.rng() >= rateValue(rules.perOwnedPlanetPerYear, input.settings.rates.mineralDiscovery)) return null;
  const mineral = MINERALS[Math.floor(input.rng() * MINERALS.length)] ?? "ironium";
  const surfaceAdd = drawInt(input.rng, rules.surfaceKt[0], rules.surfaceKt[1]);
  const concAdd = drawInt(input.rng, rules.concentrationPoints[0], rules.concentrationPoints[1]);
  return {
    ...input.world,
    surface: { ...input.world.surface, [mineral]: input.world.surface[mineral] + surfaceAdd },
    concentration: {
      ...input.world.concentration,
      [mineral]: Math.min(rules.concentrationCap, input.world.concentration[mineral] + concAdd),
    },
  };
}

function drawInt(rng: () => number, lo: number, hi: number): number {
  return lo + Math.floor(rng() * (hi - lo + 1));
}
