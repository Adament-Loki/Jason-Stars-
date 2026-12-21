import { nextPopulation, planetMaxPopulation } from "../formulas/economy.js";
import type { TurnContext } from "../context.js";

/** Step 17. Growth uses the race-wizard formula, then IL starbase bonus and overcrowd dieoff. */
export function planetGrow(ctx: TurnContext): void {
  const economy = ctx.rules.gameConfig.economy;
  const planets = [...ctx.state.planets].sort((left, right) => left.id.localeCompare(right.id));
  for (const planet of planets) {
    if (planet.owner === null || planet.population <= 0) continue;
    const player = ctx.state.players.find((item) => item.num === planet.owner);
    if (!player || player.status !== "active") continue;
    const spec = planet.starbase ? ctx.specs.get(planet.starbase.designId) : undefined;
    const maxPop = planetMaxPopulation(player, planet, spec?.utility.maxPopulation ?? 0, economy);
    planet.population = nextPopulation(player, planet, maxPop, economy);
  }
}
