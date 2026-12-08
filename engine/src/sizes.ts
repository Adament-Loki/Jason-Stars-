import type { Size, SizeName } from "@jason-stars/contracts";

/** Edge of the small map, in light years. Density for other sizes is measured against this. */
const SMALL_EDGE = 1000;

/** Fewest clusters on a small map. */
const SMALL_CLUSTER_MIN = 150;

/** Most clusters on a small map. */
const SMALL_CLUSTER_MAX = 300;

const EDGES: Record<SizeName, number> = {
  small: 1000,
  medium: 1500,
  large: 2000,
  huge: 2500,
};

/** Most players, and therefore most homeworlds, on each map size. */
const HOMEWORLD_CAPS: Record<SizeName, number> = {
  small: 10,
  medium: 16,
  large: 24,
  huge: 30,
};

/**
 * Edge length in light years for a named size.
 * Both axes use this length. The map is a square, and each pair of opposite edges meets.
 */
export function edgeFor(size: SizeName): number {
  const edge = EDGES[size];
  if (edge === undefined) throw new Error(`unknown size ${size}`);
  return edge;
}

/**
 * Inclusive cluster-count range for one size.
 * Small is 150–300 clusters on a 1,000 ly square. Every other size
 * multiplies that range by (edge / 1000)^2 and rounds to the nearest
 * integer. Half values round away from zero, so 337.5 becomes 338
 * and 937.5 becomes 938.
 */
export function clusterRange(size: SizeName): { min: number; max: number } {
  const scale = (edgeFor(size) / SMALL_EDGE) ** 2;
  return {
    min: Math.round(SMALL_CLUSTER_MIN * scale),
    max: Math.round(SMALL_CLUSTER_MAX * scale),
  };
}

/**
 * Homeworlds seeded for one size.
 * A game seats at most this many players, and each player starts with one homeworld,
 * so the map designates this many starting worlds.
 */
export function homeworldCap(size: SizeName): number {
  const cap = HOMEWORLD_CAPS[size];
  if (cap === undefined) throw new Error(`unknown size ${size}`);
  return cap;
}

/**
 * Every playable map size, as a square edge in light years.
 */
export function listUniverseSizes(): Size[] {
  return (Object.keys(EDGES) as SizeName[]).map((name) => {
    const edge = edgeFor(name);
    return { name, x: edge, y: edge, wrapX: true, wrapY: true, maxPlayers: homeworldCap(name) };
  });
}
