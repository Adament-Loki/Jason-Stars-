import { boardDistance } from "./board.js";
import { SEPARATION_RELAX } from "./game-options.js";
import { shuffle } from "./shuffle.js";

/**
 * Share of the packing step that two homeworlds must clear.
 * The full step divides the map among the seats. The slack leaves a planet
 * available on a sparse map.
 */
const SEPARATION_SLACK = 0.9;

/**
 * Closest two homeworlds may be, in light years.
 * Seats pack across the square in about sqrt(count) steps, plus one step of
 * rim, so the packing step is `edge / (sqrt(count) + 1)`. The required gap
 * is 90% of that step.
 */
export function homeworldSeparation(edge: number, count: number): number {
  return (edge / (Math.sqrt(count) + 1)) * SEPARATION_SLACK;
}

type World = { id: string; x: number; y: number };

/**
 * Marks `count` planets as homeworlds.
 * One planet is drawn from `rng`. Each planet after that is the one farthest
 * from the homeworlds already chosen, so the set spreads across the map.
 * Distance uses the shorter way around either seam. A tie follows the
 * shuffled order. Positions are copied through unchanged.
 */
export function designateHomeworlds<T extends World>(
  planets: readonly T[],
  count: number,
  rng: () => number,
  width: number,
  height: number,
  placement?: { minSeparation: number; prefer: "farthest" | "nearest" },
): Array<T & { homeworld: boolean }> {
  return placeHomeworlds(planets, count, rng, width, height, placement).planets;
}

/**
 * Same placement as {@link designateHomeworlds}.
 * `relaxed` is true when the requested gap had to shrink to seat every player.
 */
export function placeHomeworlds<T extends World>(
  planets: readonly T[],
  count: number,
  rng: () => number,
  width: number,
  height: number,
  placement?: { minSeparation: number; prefer: "farthest" | "nearest" },
): { planets: Array<T & { homeworld: boolean }>; relaxed: boolean } {
  if (count > planets.length) throw new Error(`needed ${count} homeworlds, map has ${planets.length}`);

  const order = shuffle([...planets], rng);
  const first = order[0];
  if (!first) throw new Error("no planet for a homeworld");

  const chosen: T[] = [first];
  const chosenIds = new Set<string>([first.id]);
  const rank = new Map(order.map((planet, index) => [planet.id, index]));
  let relaxed = false;
  let floor = placement?.minSeparation ?? 0;

  while (chosen.length < count) {
    const next = placement
      ? spacedPlanet(planets, chosen, chosenIds, rank, width, height, floor, placement.prefer)
      : { planet: farthestPlanet(planets, chosen, chosenIds, rank, width, height), relaxed: false, floor };
    chosen.push(next.planet);
    chosenIds.add(next.planet.id);
    if (next.relaxed) relaxed = true;
    floor = next.floor;
  }

  return {
    planets: planets.map((planet) => ({ ...planet, homeworld: chosenIds.has(planet.id) })),
    relaxed,
  };
}

/**
 * Picks the planet farthest from the homeworlds already chosen.
 * Equal distances keep the earlier planet in the shuffled order.
 */
function farthestPlanet<T extends World>(
  planets: readonly T[],
  chosen: readonly T[],
  chosenIds: ReadonlySet<string>,
  rank: ReadonlyMap<string, number>,
  width: number,
  height: number,
): T {
  let best: T | null = null;
  let bestDistance = -1;
  let bestRank = Number.POSITIVE_INFINITY;

  for (const planet of planets) {
    if (chosenIds.has(planet.id)) continue;
    const nearest = nearestHomeworld(planet, chosen, width, height);
    const place = rank.get(planet.id) ?? Number.POSITIVE_INFINITY;
    if (nearest > bestDistance + 1e-9 || (Math.abs(nearest - bestDistance) <= 1e-9 && place < bestRank)) {
      best = planet;
      bestDistance = nearest;
      bestRank = place;
    }
  }

  if (!best) throw new Error("no planet left for a homeworld");
  return best;
}

/**
 * Picks the next homeworld that clears `floor`.
 * Farthest keeps the usual spread. Nearest packs the seats toward the floor.
 * If no planet clears the floor, the floor shrinks and the pick is tried again.
 */
function spacedPlanet<T extends World>(
  planets: readonly T[],
  chosen: readonly T[],
  chosenIds: ReadonlySet<string>,
  rank: ReadonlyMap<string, number>,
  width: number,
  height: number,
  floor: number,
  prefer: "farthest" | "nearest",
): { planet: T; relaxed: boolean; floor: number } {
  let gap = floor;
  let relaxed = false;
  for (;;) {
    let best: T | null = null;
    let bestDistance = prefer === "farthest" ? -1 : Number.POSITIVE_INFINITY;
    let bestRank = Number.POSITIVE_INFINITY;
    for (const planet of planets) {
      if (chosenIds.has(planet.id)) continue;
      const nearest = nearestHomeworld(planet, chosen, width, height);
      if (nearest + 1e-9 < gap) continue;
      const place = rank.get(planet.id) ?? Number.POSITIVE_INFINITY;
      const better = prefer === "farthest"
        ? nearest > bestDistance + 1e-9
        : nearest < bestDistance - 1e-9;
      if (better || (Math.abs(nearest - bestDistance) <= 1e-9 && place < bestRank)) {
        best = planet;
        bestDistance = nearest;
        bestRank = place;
      }
    }
    if (best) return { planet: best, relaxed, floor: gap };
    gap *= SEPARATION_RELAX;
    relaxed = true;
    if (gap < 1e-6) {
      return {
        planet: farthestPlanet(planets, chosen, chosenIds, rank, width, height),
        relaxed: true,
        floor: 0,
      };
    }
  }
}

/**
 * Travel distance from one planet to the closest homeworld already chosen.
 */
function nearestHomeworld(planet: World, chosen: readonly World[], width: number, height: number): number {
  let nearest = Number.POSITIVE_INFINITY;
  for (const home of chosen) {
    const distance = boardDistance(planet.x, planet.y, home.x, home.y, width, height);
    if (distance < nearest) nearest = distance;
  }
  return nearest;
}
