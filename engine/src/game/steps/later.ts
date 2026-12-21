import { noop } from "./noop.js";

export { packetMove } from "./packets.js";
export { mysteryTraderMove, mysteryTraderMeet } from "./mystery-trader.js";
export { decaySalvage } from "./salvage.js";
export { detonateMines, decayMines, fleetSweepMines } from "./minefields.js";
export { wormholeJiggle } from "./wormholes.js";
export { randomEvents } from "./random-events.js";
export { permaform } from "./terraform.js";
export { scan } from "./detectHazards.js";
export { checkVictory } from "./victory.js";

/** Named no-op modules for spec §7 steps that later milestones fill in. */
export const fleetTransferOwner = noop;
