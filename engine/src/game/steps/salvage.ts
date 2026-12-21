import type { TurnContext } from "../context.js";
import { spaceOf } from "../space.js";
import { decayPackets } from "./packets.js";

/** Step 11. Deep-space salvage loses 10% or 10 kT, whichever is more. */
export function decaySalvage(ctx: TurnContext): void {
  const rules = spaceOf(ctx).salvage;
  for (const salvage of ctx.state.salvage) {
    salvage.cargo.i = decayOne(salvage.cargo.i, rules.decayRate, rules.decayMin);
    salvage.cargo.b = decayOne(salvage.cargo.b, rules.decayRate, rules.decayMin);
    salvage.cargo.g = decayOne(salvage.cargo.g, rules.decayRate, rules.decayMin);
  }
  ctx.state.salvage = ctx.state.salvage.filter((salvage) => salvage.cargo.i + salvage.cargo.b + salvage.cargo.g > 0);
  decayPackets(ctx, false);
}

function decayOne(amount: number, rate: number, minimum: number): number {
  if (amount <= 0) return 0;
  const byRate = amount - Math.trunc(amount * rate);
  const byMin = amount - minimum;
  return Math.max(0, Math.min(byRate, byMin));
}
