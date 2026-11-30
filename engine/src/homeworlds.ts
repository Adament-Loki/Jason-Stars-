import { boardDistance, wrapDelta } from "./board.js";
import { MIN_CENTER_SEPARATION } from "./layout-rules.js";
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

type ClusterSpot = {
  centerX: number;
  centerY: number;
  planetIds: readonly string[];
};

/**
 * Planets that sit in the last cluster before the top or bottom.
 * Left and right meet, so a cluster on that seam is not an edge cluster.
 * A cluster is the last one before the top or bottom when no other center
 * lies further that way inside a corridor one center-gap wide. The corridor
 * continues across the side seam.
 */
export function edgeClusterPlanetIds(clusters: readonly ClusterSpot[], width: number): Set<string> {
  const blocked = new Set<string>();
  for (const cluster of clusters) {
    if (!isLastBeforeEdge(cluster, clusters, width)) continue;
    for (const id of cluster.planetIds) blocked.add(id);
  }
  return blocked;
}

/**
 * Reports whether this center is the outermost cluster toward the top or bottom.
 */
function isLastBeforeEdge(cluster: ClusterSpot, clusters: readonly ClusterSpot[], width: number): boolean {
  const x = cluster.centerX;
  const y = cluster.centerY;
  const beyondBottom = clusters.some(
    (other) =>
      other !== cluster &&
      other.centerY < y - 1e-6 &&
      Math.abs(wrapDelta(other.centerX - x, width)) <= MIN_CENTER_SEPARATION,
  );
  const beyondTop = clusters.some(
    (other) =>
      other !== cluster &&
      other.centerY > y + 1e-6 &&
      Math.abs(wrapDelta(other.centerX - x, width)) <= MIN_CENTER_SEPARATION,
  );
  return !beyondBottom || !beyondTop;
}

/**
 * Marks `count` planets as homeworlds.
 * Planets in `blocked` are the outer clusters and are never chosen.
 * One eligible planet is drawn from `rng`. Each planet after that is the
 * one farthest from the homeworlds already chosen, so the set spreads
 * across the map. Distance uses the shorter way around the side seam.
 * A tie follows the shuffled order.
 * Positions are copied through unchanged.
 */
export function designateHomeworlds<T extends World>(
  planets: readonly T[],
  count: number,
  rng: () => number,
  blocked: ReadonlySet<string>,
  width: number,
): Array<T & { homeworld: boolean }> {
  const eligible = planets.filter((planet) => !blocked.has(planet.id));
  if (count > eligible.length) throw new Error(`needed ${count} homeworlds, map has ${eligible.length}`);

  const order = shuffle([...eligible], rng);
  const first = order[0];
  if (!first) throw new Error("no planet for a homeworld");

  const chosen: T[] = [first];
  const chosenIds = new Set<string>([first.id]);
  const rank = new Map(order.map((planet, index) => [planet.id, index]));

  while (chosen.length < count) {
    const next = farthestPlanet(eligible, chosen, chosenIds, rank, width);
    chosen.push(next);
    chosenIds.add(next.id);
  }

  return planets.map((planet) => ({ ...planet, homeworld: chosenIds.has(planet.id) }));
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
): T {
  let best: T | null = null;
  let bestDistance = -1;
  let bestRank = Number.POSITIVE_INFINITY;

  for (const planet of planets) {
    if (chosenIds.has(planet.id)) continue;
    const nearest = nearestHomeworld(planet, chosen, width);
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
 * Travel distance from one planet to the closest homeworld already chosen.
 */
function nearestHomeworld(planet: World, chosen: readonly World[], width: number): number {
  let nearest = Number.POSITIVE_INFINITY;
  for (const home of chosen) {
    const distance = boardDistance(planet.x, planet.y, home.x, home.y, width);
    if (distance < nearest) nearest = distance;
  }
  return nearest;
}
