import { planetMaxPopulation, resourcesPerYear } from "../formulas/economy.js";
import { planetPopScore, scoreEmpire } from "../formulas/score.js";
import { emit, type TurnContext } from "../context.js";

/** Step 33. Scores and death. Victory is checked after this step. */
export function calculateScores(ctx: TurnContext): void {
  const economy = ctx.rules.gameConfig.economy;
  const rows = [...ctx.state.players].sort((left, right) => left.num - right.num).map((player) => {
    let planets = 0;
    let starbases = 0;
    let popScore = 0;
    let resources = 0;
    for (const planet of ctx.state.planets) {
      if (planet.owner !== player.num) continue;
      planets += 1;
      if (planet.starbase) starbases += 1;
      popScore += planetPopScore(planet.population, economy);
      const spec = planet.starbase ? ctx.specs.get(planet.starbase.designId) : undefined;
      const maxPop = planetMaxPopulation(player, planet, spec?.utility.maxPopulation ?? 0, economy);
      resources += resourcesPerYear(player, planet, maxPop, economy);
    }
    let unarmed = 0;
    let escorts = 0;
    let capitals = 0;
    let ships = 0;
    for (const fleet of ctx.state.fleets) {
      if (fleet.owner !== player.num) continue;
      for (const token of fleet.tokens) {
        const rating = ctx.specs.get(token.designId)?.rating ?? 0;
        ships += token.quantity;
        if (rating < economy.scoreEscortPower) unarmed += token.quantity;
        else if (rating < economy.scoreCapitalPower) escorts += token.quantity;
        else capitals += token.quantity;
      }
    }
    const scored = scoreEmpire({
      planets,
      starbases,
      unarmed,
      escorts,
      capitals,
      resources,
      levels: player.research.level,
    }, economy);
    scored.score += popScore;
    player.stats = {
      score: scored.score,
      rank: player.num,
      resources,
      planets,
      ships: { total: ships, unarmed, escorts, capitals },
      techSum: scored.techSum,
    };
    return player;
  });
  const ranked = [...rows].sort((left, right) => right.stats.score - left.stats.score || left.num - right.num);
  ranked.forEach((player, index) => {
    player.stats.rank = index + 1;
  });
}

export function checkDeath(ctx: TurnContext): void {
  for (const player of ctx.state.players) {
    if (player.status !== "active") continue;
    const planets = ctx.state.planets.some((planet) => planet.owner === player.num && planet.population > 0);
    const fleets = ctx.state.fleets.some((fleet) => fleet.owner === player.num && fleet.tokens.some((token) => token.quantity > 0));
    if (!planets && !fleets) {
      player.status = "dead";
      emit(ctx, "playerDied", "all", { playerNum: player.num });
    }
  }
}
