/**
 * Folds a coordinate onto one loop of `span`.
 * The result is in `[0, span)`. The far edge is the same place as the start.
 */
export function wrapCoordinate(value: number, span: number): number {
  if (span <= 0) throw new Error("span must be positive");
  const wrapped = value % span;
  return wrapped < 0 ? wrapped + span : wrapped;
}

/**
 * Shortest gap around a loop.
 * The result is in `(-span / 2, span / 2]`.
 */
export function wrapDelta(delta: number, span: number): number {
  const wrapped = wrapCoordinate(delta, span);
  return wrapped > span / 2 ? wrapped - span : wrapped;
}

/**
 * Travel distance when each pair of opposite edges meets.
 * Both axes use the shorter way around the board.
 */
export function boardDistance(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  width: number,
  height: number,
): number {
  return Math.hypot(wrapDelta(ax - bx, width), wrapDelta(ay - by, height));
}
