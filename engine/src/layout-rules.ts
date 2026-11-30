/** Smallest disk around a cluster center, in light years. */
export const MIN_CLUSTER_RADIUS = 10;

/** Largest disk around a cluster center, in light years. */
export const MAX_CLUSTER_RADIUS = 15;

/**
 * Closest two planets may be, in light years.
 * This is 15% farther than the 4 ly floor, so neighbors in a cluster sit on a 4.6 ly lattice.
 * The cluster disk stays 10–15 ly, which still holds at least eight of those slots.
 */
export const MIN_PLANET_SEPARATION = 4.6;

/** Closest two cluster centers may be, in light years. */
export const MIN_CENTER_SEPARATION = 50;

/** How far a center may step while it relaxes, in light years. */
export const RELAX_RADIUS = 18;

/** Passes over the center list during relaxation. */
export const RELAX_ROUNDS = 4;

/** Steps one center may try during a single relaxation pass. */
export const RELAX_TRIES = 8;
