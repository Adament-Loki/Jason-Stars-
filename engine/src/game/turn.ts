import type { GameEvent, GameState, Seat, TurnOrders } from "@jason-stars/contracts";
import { cloneState, type TurnContext } from "./context.js";
import { applyOrders } from "./orders/apply.js";
import type { RulesBundle } from "./rules.js";
import { computeSpecs } from "./steps/compute-specs.js";
import { deliverMessages } from "./steps/deliver-messages.js";
import { finish } from "./steps/finish.js";
import {
  checkVictory,
  decayMines,
  decaySalvage,
  detonateMines,
  fleetSweepMines,
  fleetTransferOwner,
  mysteryTraderMeet,
  mysteryTraderMove,
  packetMove,
  permaform,
  randomEvents,
  scan,
  wormholeJiggle,
} from "./steps/later.js";
import { fleetBattle } from "./steps/fleet-battle.js";
import { fleetBomb } from "./steps/fleet-bomb.js";
import { fleetColonize } from "./steps/fleet-colonize.js";
import { fleetLoad, fleetScrap, fleetUnload } from "./steps/fleet-tasks.js";
import { fleetMove } from "./steps/fleet-move.js";
import { fleetRadiatingEngineDieoff, fleetRefuel, fleetRemoteMineAR, fleetRepair, waypoint1 } from "./steps/fleet-care.js";
import { NOOP_STEPS } from "./steps/noop.js";
import { planetGrow } from "./steps/planet-grow.js";
import { planetInit } from "./steps/planet-init.js";
import { planetMine } from "./steps/planet-mine.js";
import { planetProduction } from "./steps/planet-production.js";
import { playerResearch } from "./steps/player-research.js";
import { calculateScores, checkDeath } from "./steps/scores.js";

export { NOOP_STEPS };
export { validateOrders } from "./orders/apply.js";

export const TURN_STEPS = [
  "applyOrders",
  "computeSpecs",
  "planetInit",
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
  "planetMine",
  "planetProduction",
  "playerResearch",
  "planetGrow",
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
  "computeSpecsAgain",
  "scan",
  "deliverMessages",
  "calculateScores",
  "finish",
] as const;

export type TurnResult = { state: GameState; events: GameEvent[] };

/** True when every listed seat has submitted orders. Dead seats are left out by the caller. */
export function allSeatsIn(seats: readonly Pick<Seat, "num">[], orders: readonly TurnOrders[]): boolean {
  return seats.every((seat) => orders.some((row) => row.playerNum === seat.num && row.submitted));
}

/** Apply one seat's draft to a copy of the state. The committed state is unchanged. */
export function applyDraft(state: GameState, orders: TurnOrders, rules: RulesBundle): GameState {
  const ctx: TurnContext = {
    state: cloneState(state),
    rules,
    events: [],
    researchPool: new Map(),
    messages: [],
    specs: new Map(),
    drops: [],
  };
  applyOrders(ctx, { [orders.playerNum]: orders });
  return ctx.state;
}

export function generateTurn(
  state: GameState,
  ordersBySeat: Readonly<Record<number, TurnOrders>>,
  rules: RulesBundle,
): TurnResult {
  const ctx: TurnContext = {
    state: cloneState(state),
    rules,
    events: [],
    researchPool: new Map(),
    messages: [],
    specs: new Map(),
    drops: [],
  };
  applyOrders(ctx, ordersBySeat);
  computeSpecs(ctx);
  planetInit(ctx);
  fleetScrap(ctx);
  fleetUnload(ctx);
  fleetColonize(ctx);
  fleetLoad(ctx);
  packetMove(ctx);
  mysteryTraderMove(ctx);
  fleetMove(ctx);
  fleetRadiatingEngineDieoff(ctx);
  decaySalvage(ctx);
  detonateMines(ctx);
  fleetRemoteMineAR(ctx);
  planetMine(ctx);
  planetProduction(ctx);
  playerResearch(ctx);
  planetGrow(ctx);
  wormholeJiggle(ctx);
  fleetRefuel(ctx);
  randomEvents(ctx);
  fleetBattle(ctx);
  fleetBomb(ctx);
  mysteryTraderMeet(ctx);
  waypoint1(ctx);
  decayMines(ctx);
  fleetTransferOwner(ctx);
  fleetSweepMines(ctx);
  fleetRepair(ctx);
  permaform(ctx);
  computeSpecs(ctx);
  scan(ctx);
  deliverMessages(ctx);
  calculateScores(ctx);
  checkDeath(ctx);
  checkVictory(ctx);
  finish(ctx);
  return { state: ctx.state, events: ctx.events };
}
