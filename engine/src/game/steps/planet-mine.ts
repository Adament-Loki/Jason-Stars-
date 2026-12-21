import type { Minerals } from "@jason-stars/contracts";
import { depleteConcentration, homeworldConc, miningOutput, operableMines, planetMaxPopulation } from "../formulas/economy.js";
import { buildsInstallations, raceNumber } from "../race-rules.js";
import type { TurnContext } from "../context.js";

const MINERALS: (keyof Minerals)[] = ["ironium", "boranium", "germanium"];

/** Step 14. Mining adds surface minerals and depletes concentration. craig-stars, MIT. */
export function planetMine(ctx: TurnContext): void {
  const economy = ctx.rules.gameConfig.economy;
  const planets = [...ctx.state.planets].sort((left, right) => left.id.localeCompare(right.id));
  for (const planet of planets) {
    if (planet.owner === null || planet.population <= 0) continue;
    const player = ctx.state.players.find((item) => item.num === planet.owner);
    if (!player || player.status !== "active" || !buildsInstallations(player)) continue;
    const spec = planet.starbase ? ctx.specs.get(planet.starbase.designId) : undefined;
    const maxPop = planetMaxPopulation(player, planet, spec?.utility.maxPopulation ?? 0, economy);
    const mines = operableMines(player, planet, maxPop);
    if (mines <= 0) continue;
    const mout = raceNumber(player, "mout", 10);
    for (const mineral of MINERALS) {
      const conc = homeworldConc(planet, mineral, economy);
      planet.surface[mineral] += miningOutput(conc, mines, mout);
      planet.mineYears[mineral] += mines;
      const next = depleteConcentration(planet.conc[mineral], planet.mineYears[mineral], economy);
      planet.conc[mineral] = next.conc;
      planet.mineYears[mineral] = next.mineYears;
    }
  }
}
