/**
 * Shuffles `items` in place with Fisher–Yates and the caller’s generator.
 * The same generator sequence produces the same order.
 */
export function shuffle<T>(items: T[], rng: () => number): T[] {
  for (let index = items.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(rng() * (index + 1));
    const current = items[index];
    const other = items[swap];
    if (current === undefined || other === undefined) continue;
    items[index] = other;
    items[swap] = current;
  }
  return items;
}
