import type { Density, PlayerPositions } from "@jason-stars/contracts";

/**
 * Density and player-position factors.
 * Kept in step with tech-tree/scale42/game.config.json.
 * Normal and moderate are 1, so those settings leave today's maps unchanged.
 */
export const DENSITY_FACTORS: Record<Density, number> = {
  sparse: 0.6,
  normal: 1,
  dense: 1.35,
  packed: 1.7,
};

export const POSITION_FACTORS: Record<PlayerPositions, number> = {
  close: 0.8,
  moderate: 1,
  farther: 1.15,
  distant: 1.3,
};

/** Each failed homeworld gap is multiplied by this until every seat fits. */
export const SEPARATION_RELAX = 0.9;

export function isDensity(value: string): value is Density {
  return value === "sparse" || value === "normal" || value === "dense" || value === "packed";
}

export function isPlayerPositions(value: string): value is PlayerPositions {
  return value === "close" || value === "moderate" || value === "farther" || value === "distant";
}
