import { wrapCoordinate, wrapDelta } from "./board.js";
import { MIN_CENTER_SEPARATION, RELAX_RADIUS, RELAX_ROUNDS, RELAX_TRIES } from "./layout-rules.js";
import type { Point } from "./point.js";
import { shuffle } from "./shuffle.js";

/**
 * Places `clusterCount` centers inside one square map.
 * Centers start as a seeded subset of a hex lattice at least 58 ly apart,
 * measured the short way around either seam. Each center then tries a few
 * seeded steps of up to 18 ly. A step is kept only when it stays at least
 * 58 ly from every other center, including across both seams.
 *
 * Call this only after the cluster count has already been drawn from `rng`.
 * This function then consumes `rng` for the lattice shuffle and the relaxation.
 */
export function placeClusterCenters(
  edge: number,
  clusterCount: number,
  rng: () => number,
): Point[] {
  const separation = separationForCount(edge, clusterCount);
  const centers = relaxCenters(
    shuffle(hexLattice(edge, separation), rng)
      .slice(0, clusterCount)
      .map((center) => ({ x: center.x, y: center.y })),
    edge,
    rng,
    separation,
  );

  if (centers.length !== clusterCount) {
    throw new Error(`placed ${centers.length} clusters, needed ${clusterCount}`);
  }

  return centers;
}

/**
 * Builds the hex lattice of legal center slots for one map edge.
 */
function hexLattice(edge: number, separation: number): Point[] {
  const columns = Math.floor(edge / separation);
  if (columns < 1) throw new Error("map is too narrow for a cluster");
  const columnSpacing = edge / columns;
  const idealRow = (columnSpacing * Math.sqrt(3)) / 2;
  let rows = Math.floor(edge / idealRow);
  if (rows % 2 === 1) rows -= 1;
  if (rows < 2) throw new Error("map is too short for a cluster");
  const rowHeight = edge / rows;
  const centers: Point[] = [];

  for (let row = 0; row < rows; row += 1) {
    const y = row * rowHeight;
    const xOffset = (row % 2) * (columnSpacing / 2);
    for (let column = 0; column < columns; column += 1) {
      centers.push({ x: wrapCoordinate(xOffset + column * columnSpacing, edge), y });
    }
  }

  return centers;
}

/**
 * Largest center gap, at most the normal 58 ly, whose lattice can hold `count`.
 * Counts that already fit keep 58, so a normal map is unchanged.
 */
function separationForCount(edge: number, count: number): number {
  let separation = MIN_CENTER_SEPARATION;
  while (separation > 1 && hexLattice(edge, separation).length < count) {
    separation -= 1;
  }
  if (hexLattice(edge, separation).length < count) {
    throw new Error(`map cannot hold ${count} clusters`);
  }
  return separation;
}

/**
 * Nudges centers off the lattice without breaking the 58 ly gap.
 * A step that crosses a seam comes back in on the other side.
 * Centers are updated in place.
 */
function relaxCenters(centers: Point[], edge: number, rng: () => number, separation: number): Point[] {
  const index = new CenterIndex(edge, separation);
  for (const center of centers) index.insert(center);

  for (let round = 0; round < RELAX_ROUNDS; round += 1) {
    for (const center of centers) {
      for (let attempt = 0; attempt < RELAX_TRIES; attempt += 1) {
        const angle = rng() * Math.PI * 2;
        const distance = Math.sqrt(rng()) * RELAX_RADIUS;
        const x = wrapCoordinate(center.x + Math.cos(angle) * distance, edge);
        const y = wrapCoordinate(center.y + Math.sin(angle) * distance, edge);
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
  readonly #separation: number;
  readonly #cell: number;
  readonly #cols: number;
  readonly #rows: number;
  readonly #buckets: Point[][];

  /**
   * Builds empty cells that cover one map edge.
   * Columns and rows continue across the seams.
   */

  constructor(edge: number, separation: number) {
    this.#edge = edge;
    this.#separation = separation;
    this.#cell = separation / Math.SQRT2;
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
   * Each gap is the shorter way around the board. The window is three cells:
   * the last cell on an edge is shorter than the rest, so a pair 58 ly apart
   * can sit three cells apart in the index. Four cells apart is at least 82 ly.
   */
  keepsSeparation(x: number, y: number, ignore: Point): boolean {
    const wrappedX = wrapCoordinate(x, this.#edge);
    const wrappedY = wrapCoordinate(y, this.#edge);
    const col = Math.floor(wrappedX / this.#cell);
    const row = Math.floor(wrappedY / this.#cell);
    const min2 = this.#separation * this.#separation;

    for (let dj = -3; dj <= 3; dj += 1) {
      const j = mod(row + dj, this.#rows);
      for (let di = -3; di <= 3; di += 1) {
        const i = mod(col + di, this.#cols);
        const bucket = this.#buckets[j * this.#cols + i];
        if (!bucket) continue;
        for (const other of bucket) {
          if (other === ignore) continue;
          const dx = wrapDelta(other.x - wrappedX, this.#edge);
          const dy = wrapDelta(other.y - wrappedY, this.#edge);
          if (dx * dx + dy * dy < min2) return false;
        }
      }
    }

    return true;
  }

  /**
   * Returns the cell for a position, folded onto the board.
   */
  #bucket(x: number, y: number): Point[] {
    const wrappedX = wrapCoordinate(x, this.#edge);
    const wrappedY = wrapCoordinate(y, this.#edge);
    const col = mod(Math.floor(wrappedX / this.#cell), this.#cols);
    const row = mod(Math.floor(wrappedY / this.#cell), this.#rows);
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

