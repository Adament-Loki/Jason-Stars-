/**
 * Planets placed around one center.
 * A cluster is a generation detail. It is not stored on the universe
 * document and it is not drawn.
 */
export class Cluster {
  readonly #id: string;
  readonly #centerX: number;
  readonly #centerY: number;
  readonly #radius: number;
  readonly #planetIds: readonly string[];

  /**
   * Records the center, the disk radius in light years, and the planets in this cluster.
   * `planetIds` is copied. Later edits to the caller’s array do not change the cluster.
   */
  constructor(
    id: string,
    centerX: number,
    centerY: number,
    radius: number,
    planetIds: readonly string[],
  ) {
    this.#id = id;
    this.#centerX = centerX;
    this.#centerY = centerY;
    this.#radius = radius;
    this.#planetIds = Object.freeze([...planetIds]);
  }

  /** Stable id, `cluster-1` onward in placement order. */
  get id(): string {
    return this.#id;
  }

  /** Center x in light years. */
  get centerX(): number {
    return this.#centerX;
  }

  /** Center y in light years. */
  get centerY(): number {
    return this.#centerY;
  }

  /** Disk radius in light years. Planets lie on or inside this disk. */
  get radius(): number {
    return this.#radius;
  }

  /** Planet ids in this cluster, in the order they were placed. */
  get planetIds(): readonly string[] {
    return this.#planetIds;
  }
}
