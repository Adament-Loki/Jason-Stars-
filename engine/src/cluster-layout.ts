import {
  MAX_CLUSTER_RADIUS,
  MIN_CENTER_SEPARATION,
  RELAX_RADIUS,
  RELAX_ROUNDS,
  RELAX_TRIES,
} from "./layout-rules.js";
import type { Point } from "./point.js";
import { shuffle } from "./shuffle.js";

/**
 * Inset from each edge, in light years.
 * A cluster disk is at most 15 ly, so a center inside this inset keeps
 * every planet on the map.
 */
const BORDER = MAX_CLUSTER_RADIUS;

/**
 * Places `clusterCount` centers inside one square map.
 * Centers start as a seeded subset of a hex lattice 58 ly apart, then
 * each one tries a few seeded steps of up to 18 ly. A step is kept only
 * when the center stays inside the inset and at least 58 ly from every
 * other center.
 *
 * Call this only after the cluster count has already been drawn from `rng`.
 * This function then consumes `rng` for the lattice shuffle and the relaxation.
 */
export function placeClusterCenters(
  edge: number,
  clusterCount: number,
  rng: () => number,
): Point[] {
  const centers = relaxCenters(
    shuffle(hexLattice(edge), rng)
      .slice(0, clusterCount)
      .map((center) => ({ x: center.x, y: center.y })),
    edge,
    rng,
  );

  if (centers.length !== clusterCount) {
    throw new Error(`placed ${centers.length} clusters, needed ${clusterCount}`);
  }

  return centers;
}

/**
 * Builds the hex lattice of legal center slots for one map edge.
 */
function hexLattice(edge: number): Point[] {
  const rowHeight = (MIN_CENTER_SEPARATION * Math.sqrt(3)) / 2;
  const limit = edge - BORDER;
  const centers: Point[] = [];

  for (let row = 0; ; row += 1) {
    const y = BORDER + row * rowHeight;
    if (y > limit) break;
    const xOffset = (row % 2) * (MIN_CENTER_SEPARATION / 2);
    for (let x = BORDER + xOffset; x <= limit; x += MIN_CENTER_SEPARATION) {
      centers.push({ x, y });
    }
  }

  return centers;
}

/**
 * Nudges centers off the lattice without breaking the 58 ly gap or the inset.
 * Centers are updated in place.
 */
function relaxCenters(centers: Point[], edge: number, rng: () => number): Point[] {
  const index = new CenterIndex(edge);
  for (const center of centers) index.insert(center);

  for (let round = 0; round < RELAX_ROUNDS; round += 1) {
    for (const center of centers) {
      for (let attempt = 0; attempt < RELAX_TRIES; attempt += 1) {
        const angle = rng() * Math.PI * 2;
        const distance = Math.sqrt(rng()) * RELAX_RADIUS;
        const x = center.x + Math.cos(angle) * distance;
        const y = center.y + Math.sin(angle) * distance;
        if (x < BORDER || y < BORDER || x > edge - BORDER || y > edge - BORDER) continue;
        if (!index.keepsSeparation(x, y, center)) continue;
        index.move(center, x, y);
        break;
      }
    }
  }

  return centers;
}

/**
 * Spatial hash of cluster centers.
 * A separation check only looks in nearby cells, which is enough because
 * a kept center is never closer than 58 ly to another.
 */
class CenterIndex {
  readonly #cell: number;
  readonly #cols: number;
  readonly #rows: number;
  readonly #buckets: Point[][];

  /**
   * Builds empty cells that cover one map edge.
   */
  constructor(edge: number) {
    this.#cell = MIN_CENTER_SEPARATION / Math.SQRT2;
    this.#cols = Math.max(1, Math.ceil(edge / this.#cell));
    this.#rows = Math.max(1, Math.ceil(edge / this.#cell));
    this.#buckets = Array.from({ length: this.#cols * this.#rows }, () => []);
  }

  /**
   * Adds a center to the cell that contains its current position.
   */
  insert(center: Point): void {
    this.#bucket(center.x, center.y).push(center);
  }

  /**
   * Moves a center that is already in the index.
   * The center object is updated in place, then filed in its new cell.
   */
  move(center: Point, x: number, y: number): void {
    const from = this.#bucket(center.x, center.y);
    const at = from.indexOf(center);
    if (at < 0) throw new Error("center missing from index");
    from.splice(at, 1);
    center.x = x;
    center.y = y;
    this.#bucket(x, y).push(center);
  }

  /**
   * Reports whether (x, y) is at least 58 ly from every center except `ignore`.
   */
  keepsSeparation(x: number, y: number, ignore: Point): boolean {
    const col = Math.floor(x / this.#cell);
    const row = Math.floor(y / this.#cell);
    const min2 = MIN_CENTER_SEPARATION * MIN_CENTER_SEPARATION;

    for (let j = Math.max(0, row - 2); j <= Math.min(this.#rows - 1, row + 2); j += 1) {
      for (let i = Math.max(0, col - 2); i <= Math.min(this.#cols - 1, col + 2); i += 1) {
        const bucket = this.#buckets[j * this.#cols + i];
        if (!bucket) continue;
        for (const other of bucket) {
          if (other === ignore) continue;
          const dx = other.x - x;
          const dy = other.y - y;
          if (dx * dx + dy * dy < min2) return false;
        }
      }
    }

    return true;
  }

  /**
   * Returns the cell for a position, clamped onto the map.
   */
  #bucket(x: number, y: number): Point[] {
    const col = clampIndex(Math.floor(x / this.#cell), this.#cols);
    const row = clampIndex(Math.floor(y / this.#cell), this.#rows);
    const bucket = this.#buckets[row * this.#cols + col];
    if (!bucket) throw new Error("center index out of range");
    return bucket;
  }
}

/**
 * Clamps a cell coordinate onto `[0, length)`.
 */
function clampIndex(index: number, length: number): number {
  if (index < 0) return 0;
  if (index >= length) return length - 1;
  return index;
}
