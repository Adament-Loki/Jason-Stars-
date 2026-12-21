import type { TurnContext } from "../context.js";

/** Steps whose rules land in a later milestone. The pipeline still calls them in order. */
export function noop(_ctx: TurnContext): void {}

export const NOOP_STEPS = [
  "packetMove",
  "mysteryTraderMove",
  "decaySalvage",
  "detonateMines",
  "wormholeJiggle",
  "randomEvents",
  "fleetBattle",
  "fleetBomb",
  "mysteryTraderMeet",
  "decayMines",
  "fleetTransferOwner",
  "fleetSweepMines",
  "permaform",
  "scan",
  "checkVictory",
] as const;
