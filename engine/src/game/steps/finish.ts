import type { TurnContext } from "../context.js";

/** Step 34. Advance the year and put collections in a stable order. */
export function finish(ctx: TurnContext): void {
  ctx.state.year += 1;
  ctx.state.stateVersion += 1;
  ctx.state.players.sort((left, right) => left.num - right.num);
  ctx.state.planets.sort((left, right) => left.id.localeCompare(right.id));
  ctx.state.fleets.sort((left, right) => left.id.localeCompare(right.id));
  ctx.state.designs.sort((left, right) => left.id.localeCompare(right.id));
  ctx.state.battles.sort((left, right) => left.id.localeCompare(right.id));
  ctx.state.salvage.sort((left, right) => left.id.localeCompare(right.id));
  for (const fleet of ctx.state.fleets) {
    fleet.age += 1;
    if (fleet.waypoints.length <= 1) fleet.idleTurns += 1;
    else fleet.idleTurns = 0;
  }
}
