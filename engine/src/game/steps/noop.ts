import type { TurnContext } from "../context.js";

/** Steps whose rules land in a later milestone. The pipeline still calls them in order. */
export function noop(_ctx: TurnContext): void {}

export const NOOP_STEPS = [
  "fleetScrap",
  "fleetUnload",
  "fleetColonize",
  "fleetLoad",
  "packetMove",
  "mysteryTraderMove",
  "fleetMove",
  "fleetRadiatingEngineDieoff",
  "decaySalvage",
  "detonateMines",
  "fleetRemoteMineAR",
  "wormholeJiggle",
  "fleetRefuel",
  "randomEvents",
  "fleetBattle",
  "fleetBomb",
  "mysteryTraderMeet",
  "waypoint1",
  "decayMines",
  "fleetTransferOwner",
  "fleetSweepMines",
  "fleetRepair",
  "permaform",
  "scan",
  "checkVictory",
] as const;
