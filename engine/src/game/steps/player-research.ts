import { designCap } from "../../design/caps.js";
import { applyResearchTurn } from "../../research/turn.js";
import { researchProfileFromRace } from "../../research/profile.js";
import { raceFromJson } from "../../race/race.js";
import { emit, type TurnContext } from "../context.js";
import {
  bleedingEdgeTechnology,
  generalizedResearch,
  lrtsOf,
  prtOf,
  researchSlowTech,
  weaponsResearchFactor,
} from "../race-rules.js";

/** Step 16. Spends the step-15 pool through applyResearchTurn, then refreshes design slots. */
export function playerResearch(ctx: TurnContext): void {
  const parts = [...ctx.rules.registry.parts.values()];
  for (const player of [...ctx.state.players].sort((left, right) => left.num - right.num)) {
    if (player.status !== "active") continue;
    const race = raceFromJson(player.race);
    const profile = researchProfileFromRace({
      prt: prtOf(player),
      lrts: lrtsOf(player),
      rates: race.rates,
      tech: race.tech,
      ...(race.rates8 ? { rates8: race.rates8 } : {}),
      ...(race.tech8 ? { tech8: race.tech8 } : {}),
      name: race.name,
    }, ctx.rules.registry.config);
    if (!profile.ok) continue;
    const factors = { ...profile.profile.factors };
    factors.weapons = factors.weapons * weaponsResearchFactor(player, ctx.rules.gameConfig.economy);
    if (bleedingEdgeTechnology(player)) {
      factors.miniaturization = factors.miniaturization * ctx.rules.gameConfig.economy.bleedingEdgeMiniFactor;
    }
    const pool = ctx.researchPool.get(player.num) ?? 0;
    const before = player.research.budgetPct;
    const result = applyResearchTurn({
      state: { ...player.research, budgetPct: 100 },
      resources: pool,
      config: ctx.rules.registry.config,
      costs: ctx.rules.registry.costs,
      factors,
      slowTech: researchSlowTech(player, ctx.state.slowTech),
      generalized: generalizedResearch(player),
      prt: prtOf(player),
      parts,
    });
    player.research = { ...result.state, budgetPct: before };
    for (const event of result.events) {
      if (event.type === "level") emit(ctx, "techLevel", [player.num], { playerNum: player.num, field: event.field, level: event.level });
      else emit(ctx, "partUnlocked", [player.num], { playerNum: player.num, partId: event.partId, name: event.name });
    }
    const construction = player.research.level.construction;
    const shipBase = ctx.rules.designConfig.designCaps.base.ship;
    const starbaseBase = ctx.rules.designConfig.designCaps.base.starbase;
    player.designSlotBonus = {
      ship: designCap(ctx.rules.designConfig, "ship", construction) - shipBase,
      starbase: designCap(ctx.rules.designConfig, "starbase", construction) - starbaseBase,
    };
  }
}
