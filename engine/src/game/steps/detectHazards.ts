import { emit, type TurnContext } from "../context.js";
import { scanState } from "../scan.js";

/** Step 31. Scanners, cloak, intel memory, and hazard detection. */
export function scan(ctx: TurnContext): void {
  detectHazards(ctx);
}

export function detectHazards(ctx: TurnContext): void {
  scanState(ctx.state, ctx.rules, (type, audience, payload) => emit(ctx, type, audience, payload));
}
