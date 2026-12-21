import type { PlanetState, PlayerState, QueueItem } from "@jason-stars/contracts";
import { ATTRIBUTE_MAX, ATTRIBUTE_MIN } from "@jason-stars/contracts";
import { emit, type TurnContext } from "../context.js";
import { orbitingPlanet, orderedFleets, playerByNum, specOf } from "../fleets.js";
import { relationOf } from "../combat.js";
import { orbitalTerraformAnyWorld, terraformCostFactor, terraformRangeBonus } from "../race-rules.js";
import { raceCentre, spaceOf } from "../space.js";

type Axis = "grav" | "temp" | "rad";

export function terraformCost(ctx: TurnContext, player: PlayerState): number {
  const space = spaceOf(ctx).terraform;
  return Math.max(1, Math.round(ctx.rules.gameConfig.economy.terraformResources * terraformCostFactor(player, space.atCostFactor, space.ilCostFactor)));
}

export function terraformRange(ctx: TurnContext, player: PlayerState): number {
  const bio = player.research.level.biotechnology ?? 0;
  return bio * spaceOf(ctx).terraform.click + terraformRangeBonus(player, spaceOf(ctx).terraform.atRangeBonus);
}

/** One production click. Returns false when no axis can move. */
export function terraformOnce(ctx: TurnContext, player: PlayerState, planet: PlanetState, towardIdeal: boolean): boolean {
  const centre = raceCentre(player);
  const range = terraformRange(ctx, player);
  const click = spaceOf(ctx).terraform.click;
  let best: Axis | null = null;
  let bestGap = 0;
  for (const axis of ["grav", "temp", "rad"] as const) {
    const index = axis === "grav" ? 0 : axis === "temp" ? 1 : 2;
    if (centre.immune[index]) continue;
    const ideal = centre[axis];
    const current = planet.env[axis];
    const gap = towardIdeal ? Math.abs(ideal - current) : -Math.abs(ideal - current);
    if (towardIdeal && gap <= 0) continue;
    if (!towardIdeal && Math.abs(ideal - current) <= 0) continue;
    if (best === null || gap > bestGap) {
      best = axis;
      bestGap = gap;
    }
  }
  if (!best) return false;
  const ideal = centre[best];
  const current = planet.env[best];
  const direction = towardIdeal ? (ideal > current ? 1 : -1) : ideal > current ? -1 : 1;
  const next = clamp(current + direction * click);
  const fromBase = next - planet.baseEnv[best];
  if (towardIdeal && Math.abs(fromBase) > range) return false;
  planet.env[best] = next;
  planet.terraformedDelta[best] = planet.env[best] - planet.baseEnv[best];
  emit(ctx, "terraformed", [player.num], { planetId: planet.id, axis: best, value: next });
  return true;
}

export function alchemyOnce(ctx: TurnContext, player: PlayerState, planet: PlanetState, funds: { resources: number }): boolean {
  const cost = ctx.rules.gameConfig.economy.alchemyResources;
  if (funds.resources < cost) return false;
  funds.resources -= cost;
  const each = spaceOf(ctx).alchemyMineralsEach;
  planet.surface.ironium += each;
  planet.surface.boranium += each;
  planet.surface.germanium += each;
  emit(ctx, "alchemy", [player.num], { planetId: planet.id, minerals: each });
  return true;
}

/** Step 29. Permaform and instaform stay unused unless a race has those traits. Orbital terraform runs here. */
export function permaform(ctx: TurnContext): void {
  for (const fleet of orderedFleets(ctx.state)) {
    const rate = fleet.tokens.reduce((sum, token) => sum + (specOf(ctx, token.designId)?.utility.terraform ?? 0) * token.quantity, 0);
    if (rate <= 0) continue;
    const planet = orbitingPlanet(ctx.state, fleet);
    const player = playerByNum(ctx.state, fleet.owner);
    if (!planet || !player || planet.owner === null) continue;
    const friend = relationOf(ctx.state, fleet.owner, planet.owner) === "friend";
    const enemy = relationOf(ctx.state, fleet.owner, planet.owner) === "enemy";
    if (!friend && !(enemy && orbitalTerraformAnyWorld(player) && !planet.starbase)) continue;
    const towardIdeal = friend || planet.owner === fleet.owner;
    for (let step = 0; step < rate; step += 1) {
      if (!terraformOnce(ctx, player, planet, towardIdeal)) break;
    }
  }
}

export function autoTerraformTarget(item: QueueItem): "max" | "min" | "once" | null {
  if (item.kind === "autoMaxTerraform") return "max";
  if (item.kind === "autoMinTerraform") return "min";
  if (item.kind === "terraform") return "once";
  return null;
}

function clamp(value: number): number {
  return Math.max(ATTRIBUTE_MIN, Math.min(ATTRIBUTE_MAX, value));
}
