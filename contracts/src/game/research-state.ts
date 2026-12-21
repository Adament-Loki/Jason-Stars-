/** Same fields as `ResearchState` in `engine/src/research/turn.ts`. Contracts stay free of an engine import. */
export const RESEARCH_STATE_FIELDS = [
  "energy",
  "weapons",
  "propulsion",
  "construction",
  "electronics",
  "biotechnology",
  "miniaturization",
  "planetary",
] as const;

export type ResearchField = (typeof RESEARCH_STATE_FIELDS)[number];

export type ResearchState = {
  level: Record<ResearchField, number>;
  progress: Record<ResearchField, number>;
  budgetPct: number;
  allocation: Record<ResearchField, number>;
  locks: Record<ResearchField, boolean>;
  grPrimary: ResearchField;
  lastPool: number;
  lastShares: Record<ResearchField, number>;
  lastTurnAllocation: Record<ResearchField, number>;
  treasury: number;
};
