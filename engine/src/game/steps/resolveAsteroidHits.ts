import type { FleetState } from "@jason-stars/contracts";
import { defaultEventsConfig } from "../../events/config.js";
import { resolveAsteroidHits } from "../../events/hazards.js";
import { emit, type TurnContext } from "../context.js";
import { specOf, turnRng } from "../fleets.js";

/** Step 9 helper. Asteroid fields use the standard minefield profile, scaled by damageFactor. */
export function hitAsteroids(
  ctx: TurnContext,
  fleet: FleetState,
  from: { x: number; y: number },
  to: { x: number; y: number },
  warp: number,
): void {
  const profile = defaultEventsConfig.minefield.standard;
  const hits = resolveAsteroidHits({
    from,
    to,
    warp,
    edge: ctx.state.size.x,
    year: ctx.state.year,
    hazards: ctx.state.hazards,
    rng: turnRng(ctx.state, `asteroid:${fleet.id}`),
    safeWarp: profile.safeWarp,
    perLyChance: profile.perLyChance,
    perHitDamage: profile.perHitDamage,
    damageFactor: defaultEventsConfig.hazards.asteroidField.damageFactor,
    hitChanceFactor: defaultEventsConfig.hazards.asteroidField.hitChanceFactor,
  });
  const damage = hits.reduce((sum, hit) => sum + hit.damage, 0);
  if (damage <= 0) return;
  applyFleetDamage(ctx, fleet, damage);
  emit(ctx, "asteroidHit", [fleet.owner], { fleetId: fleet.id, damage, hits: hits.reduce((sum, hit) => sum + hit.hits, 0) });
}

export function applyFleetDamage(ctx: TurnContext, fleet: FleetState, damage: number): void {
  let left = damage;
  for (const token of fleet.tokens) {
    if (left <= 0) break;
    const armor = Math.max(1, specOf(ctx, token.designId)?.armor ?? 1);
    token.damagedQuantity = token.quantity;
    token.damagePerShip += left;
    left = 0;
    while (token.damagePerShip >= armor && token.quantity > 0) {
      token.quantity -= 1;
      token.damagedQuantity = Math.max(0, token.damagedQuantity - 1);
      token.damagePerShip = Math.max(0, token.damagePerShip - armor);
    }
    if (token.quantity <= 0) {
      token.quantity = 0;
      token.damagedQuantity = 0;
      token.damagePerShip = 0;
    } else if (token.damagePerShip <= 0) {
      token.damagedQuantity = 0;
    }
  }
  fleet.tokens = fleet.tokens.filter((token) => token.quantity > 0);
}
