import { wrapCoordinate, wrapDelta } from "./board.js";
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
 * Inset from the top and bottom, in light years.
 * A cluster disk is at most 15 ly, so a center inside this inset keeps
 * every planet between the top and bottom. Left and right meet, so a
 * center may sit on that seam and its planets fold around it.
 */
const BORDER = MAX_CLUSTER_RADIUS;

/**
 * Places `clusterCount` centers inside one square map.
 * Centers start as a seeded subset of a hex lattice at least 58 ly apart,
 * measured the short way around the left-right seam. Each center then tries
 * a few seeded steps of up to 18 ly. A step is kept only when the center
 * stays inside the top and bottom inset and at least 58 ly from every
 * other center, including across the seam.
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
  const columns = Math.floor(edge / MIN_CENTER_SEPARATION);
  if (columns < 1) throw new Error("map is too narrow for a cluster");
  const columnSpacing = edge / columns;
  const rowHeight = (MIN_CENTER_SEPARATION * Math.sqrt(3)) / 2;
  const limit = edge - BORDER;
  const centers: Point[] = [];

  for (let row = 0; ; row += 1) {
    const y = BORDER + row * rowHeight;
    if (y > limit) break;
    const xOffset = (row % 2) * (columnSpacing / 2);
    for (let column = 0; column < columns; column += 1) {
      centers.push({ x: wrapCoordinate(xOffset + column * columnSpacing, edge), y });
    }
  }

  return centers;
}

/**
 * Nudges centers off the lattice without breaking the 58 ly gap or the top and bottom inset.
 * A step that crosses the side seam comes back in on the other side.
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
        const x = wrapCoordinate(center.x + Math.cos(angle) * distance, edge);
        const y = center.y + Math.sin(angle) * distance;
        if (y < BORDER || y > edge - BORDER) continue;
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
  readonly #edge: number;
  readonly #cell: number;
  readonly #cols: number;
  readonly #rows: number;
  readonly #buckets: Point[][];

  /**
   * Builds empty cells that cover one map edge.
   * Columns continue across the left-right seam. Rows do not.
   */
  constructor(edge: number) {
    this.#edge = edge;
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
   * The horizontal gap is the shorter way around the board.
   */
  keepsSeparation(x: number, y: number, ignore: Point): boolean {
    const wrappedX = wrapCoordinate(x, this.#edge);
    const col = Math.floor(wrappedX / this.#cell);
    const row = Math.floor(y / this.#cell);
    const min2 = MIN_CENTER_SEPARATION * MIN_CENTER_SEPARATION;

    for (let j = Math.max(0, row - 2); j <= Math.min(this.#rows - 1, row + 2); j += 1) {
      for (let di = -2; di <= 2; di += 1) {
        const i = mod(col + di, this.#cols);
        const bucket = this.#buckets[j * this.#cols + i];
        if (!bucket) continue;
        for (const other of bucket) {
          if (other === ignore) continue;
          const dx = wrapDelta(other.x - wrappedX, this.#edge);
          const dy = other.y - y;
          if (dx * dx + dy * dy < min2) return false;
        }
      }
    }

    return true;
  }

  /**
   * Returns the cell for a position.
   * X folds onto the board. Y is clamped onto the map.
   */
  #bucket(x: number, y: number): Point[] {
    const wrappedX = wrapCoordinate(x, this.#edge);
    const col = clampIndex(Math.floor(wrappedX / this.#cell), this.#cols);
    const row = clampIndex(Math.floor(y / this.#cell), this.#rows);
    const bucket = this.#buckets[row * this.#cols + col];
    if (!bucket) throw new Error("center index out of range");
    return bucket;
  }
}

/**
 * Positive remainder, so a column just left of 0 lands on the last column.
 */
function mod(index: number, length: number): number {
  return ((index % length) + length) % length;
}

/**
 * Clamps a cell coordinate onto `[0, length)`.
 */
function clampIndex(index: number, length: number): number {
  if (index < 0) return 0;
  if (index >= length) return length - 1;
  return index;
}
