import type { TurnContext } from "../context.js";

/** Step 2. Clears the per-turn bomb flag. */
export function planetInit(ctx: TurnContext): void {
  for (const planet of ctx.state.planets) planet.bombedThisYear = false;
}
