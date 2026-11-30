/** Smallest disk around a cluster center, in light years. */
export const MIN_CLUSTER_RADIUS = 10;

/** Largest disk around a cluster center, in light years. */
export const MAX_CLUSTER_RADIUS = 15;

/**
 * Closest two planets may be, in light years.
 * This is 15% farther than the 4 ly floor. A hexagon or star uses the disk
 * radius for its outline, so most neighbors sit farther apart than this floor.
 */
export const MIN_PLANET_SEPARATION = 4.6;

/**
 * Closest two cluster centers may be, in light years.
 * The map rule is at least 50. Centers stay at least 58 apart, which still
 * fits the largest cluster count on every size and leaves about 28 ly of
 * open space between the rims of two 15 ly disks.
 */
export const MIN_CENTER_SEPARATION = 58;

/** How far a center may step while it relaxes, in light years. */
export const RELAX_RADIUS = 18;

/** Passes over the center list during relaxation. */
export const RELAX_ROUNDS = 4;

/** Steps one center may try during a single relaxation pass. */
export const RELAX_TRIES = 8;
