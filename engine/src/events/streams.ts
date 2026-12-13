import { hash32 } from "../battle/seed.js";
import { createRng } from "../rng.js";

/** One independent stream. The key is the whole identity of the draws. */
export function eventStream(key: string): () => number {
  return createRng(hash32(key));
}

/**
 * floor(expected), plus one more when the next draw falls under the fraction.
 * Always consumes one draw, including when the fraction is zero.
 */
export function drawCount(rng: () => number, expected: number): number {
  const whole = Math.floor(expected);
  const fraction = expected - whole;
  return whole + (rng() < fraction ? 1 : 0);
}
