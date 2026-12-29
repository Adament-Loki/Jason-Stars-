import { emit, type TurnContext } from "../context.js";

/** Step 32. Mail sent this turn is delivered as events. */
export function deliverMessages(ctx: TurnContext): void {
  for (const message of ctx.messages) {
    const audience = message.to === "all" ? "all" : [message.from, message.to];
    emit(ctx, "message", audience, { from: message.from, to: message.to, text: message.text });
  }
  ctx.messages = [];
}
