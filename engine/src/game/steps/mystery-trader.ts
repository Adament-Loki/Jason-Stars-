import type { MysteryTrader, PlayerState, ShipDesign } from "@jason-stars/contracts";
import { wrapCoordinate } from "../../board.js";
import { defaultEventsConfig } from "../../events/config.js";
import { mysteryTraderMessage } from "../../events/messages.js";
import { eventStream } from "../../events/streams.js";
import { mysteryTraderSpawns } from "../../events/trader.js";
import { FIELDS, type Field } from "../../research/fields.js";
import { emit, type TurnContext } from "../context.js";
import { designById, distanceBetween, orderedFleets, playerByNum, spawnFleet, stepToward } from "../fleets.js";
import { spaceOf } from "../space.js";

const PART_IDS = [
  "multi-contained-munition",
  "hush-a-boom",
  "enigma-pulsar",
  "anti-matter-torpedo",
  "langston-shell",
  "mega-poly-shell",
  "multi-cargo-pod",
  "jump-gate",
  "alien-miner",
  "multi-function-pod",
  "genesis-device",
  "mini-morph",
] as const;

/** Step 8. Traders move, sometimes speed up, and leave or make another pass. */
export function mysteryTraderMove(ctx: TurnContext): void {
  const state = ctx.state.mysteryTrader;
  if (!state) return;
  const rules = spaceOf(ctx).mysteryTrader;
  const rng = eventStream(`${ctx.state.gameSeed}:${ctx.state.year}:mystery-trader:move`);
  const kept: MysteryTrader[] = [];
  for (const trader of [...state.traders].sort((left, right) => left.id.localeCompare(right.id))) {
    if (rng() < 1 / rules.chanceCourseChange) {
      trader.warp = Math.min(rules.maxWarp, trader.warp + 1);
      if (rng() < 1 / rules.chanceSpeedUpOnly) {
        trader.destination = farEdge(ctx, trader, rng);
        note(ctx, "mtCourseChanged", `The Mystery Trader changed course and is now at warp ${trader.warp}.`);
      } else {
        note(ctx, "mtCourseChanged", `The Mystery Trader sped up to warp ${trader.warp}.`);
      }
    }
    const travel = trader.warp * trader.warp;
    const total = distanceBetween(ctx.state, trader.x, trader.y, trader.destination.x, trader.destination.y);
    if (travel >= total - 1e-6) {
      const others = state.traders.filter((item) => item.id !== trader.id).length;
      const active = ctx.state.players.filter((player) => player.status === "active");
      const allRewarded = active.every((player) => trader.playersRewarded.includes(player.num));
      if (others === 0 && !allRewarded && rng() < 1 / rules.chanceAgain) {
        trader.x = trader.destination.x;
        trader.y = trader.destination.y;
        trader.warp = Math.max(rules.minWarp, trader.warp - 1);
        trader.destination = farEdge(ctx, trader, rng);
        note(ctx, "mtAnotherPass", "The Mystery Trader is making another pass.");
        kept.push(trader);
      } else {
        note(ctx, "mtLeft", "The Mystery Trader has left the universe.");
      }
      continue;
    }
    const point = stepToward(ctx.state, { x: trader.x, y: trader.y }, trader.destination, travel);
    trader.x = point.x;
    trader.y = point.y;
    kept.push(trader);
  }
  state.traders = kept;
}

/** Step 23. Meetings and rewards, then a spawn roll. */
export function mysteryTraderMeet(ctx: TurnContext): void {
  if (ctx.state.randomEvents.rates.mysteryTrader === "off") {
    ctx.state.mysteryTrader = null;
    return;
  }
  if (!ctx.state.mysteryTrader) ctx.state.mysteryTrader = { traders: [], nextNum: 1 };
  meetTraders(ctx);
  spawnTrader(ctx);
}

function meetTraders(ctx: TurnContext): void {
  const state = ctx.state.mysteryTrader;
  if (!state) return;
  const need = spaceOf(ctx).mysteryTrader.requestedBoonKt;
  for (const fleet of orderedFleets(ctx.state)) {
    const waypoint = fleet.waypoints[0];
    if (!waypoint || waypoint.target.kind !== "mysteryTrader") continue;
    const trader = closestTrader(ctx, fleet.x, fleet.y);
    if (!trader) continue;
    if (distanceBetween(ctx.state, fleet.x, fleet.y, trader.x, trader.y) > 1) continue;
    const player = playerByNum(ctx.state, fleet.owner);
    if (!player) continue;
    if (trader.playersRewarded.includes(player.num)) {
      const message = mysteryTraderMessage("mtAlreadyRewarded", "The Mystery Trader has already rewarded you.");
      emit(ctx, message.type, [player.num], { traderId: trader.id, text: message.text });
      continue;
    }
    const minerals = fleet.cargo.ironium + fleet.cargo.boranium + fleet.cargo.germanium;
    if (minerals < need) {
      const message = mysteryTraderMessage("mtMetNoReward", `The Mystery Trader wants ${need} kT of minerals.`);
      emit(ctx, message.type, [player.num], { traderId: trader.id, text: message.text });
      continue;
    }
    fleet.cargo.ironium = 0;
    fleet.cargo.boranium = 0;
    fleet.cargo.germanium = 0;
    trader.playersRewarded.push(player.num);
    const reward = grantReward(ctx, player, trader, minerals);
    const message = mysteryTraderMessage("mtMet", reward);
    emit(ctx, message.type, [player.num], { traderId: trader.id, text: message.text });
  }
}

function spawnTrader(ctx: TurnContext): void {
  const state = ctx.state.mysteryTrader;
  if (!state) return;
  const rng = eventStream(`${ctx.state.gameSeed}:${ctx.state.year}:mystery-trader`);
  const due = mysteryTraderSpawns({
    year: ctx.state.year,
    startYear: ctx.rules.gameConfig.startYear,
    tradersAlive: state.traders.length,
    rng,
    settings: ctx.state.randomEvents,
    config: defaultEventsConfig,
  });
  if (!due) return;
  const rules = spaceOf(ctx).mysteryTrader;
  const start = edgePoint(ctx, rng);
  const trader: MysteryTrader = {
    id: `mt${state.nextNum}`,
    num: state.nextNum,
    x: start.x,
    y: start.y,
    destination: opposite(ctx, start),
    warp: rules.minWarp + 1 + Math.floor(rng() * (rules.maxWarp - rules.minWarp)),
    requestedBoonKt: rules.requestedBoonKt,
    rewardType: pickReward(ctx, rng),
    playersRewarded: [],
    spawnedYear: ctx.state.year,
  };
  if (trader.rewardType === "part") trader.rewardPartId = PART_IDS[Math.floor(rng() * PART_IDS.length)] ?? "jump-gate";
  state.nextNum += 1;
  state.traders.push(trader);
  note(ctx, "mtSpawned", `A Mystery Trader has entered the universe at (${trader.x}, ${trader.y}).`);
}

function grantReward(ctx: TurnContext, player: PlayerState, trader: MysteryTrader, minerals: number): string {
  if (trader.rewardType === "research") {
    const levels = researchLevels(ctx, player, minerals);
    applyResearch(ctx, player, levels);
    return `The Mystery Trader gave ${levels} research levels.`;
  }
  if (trader.rewardType === "ships") {
    giftShips(ctx, player, trader);
    return "The Mystery Trader gave ships.";
  }
  const partId = trader.rewardType === "genesis" ? "genesis-device" : trader.rewardType === "jumpGate" ? "jump-gate" : trader.rewardPartId ?? "jump-gate";
  const gift = player.mtPartsOwned.includes(partId) ? PART_IDS.find((id) => !player.mtPartsOwned.includes(id)) : partId;
  if (!gift) {
    giftShips(ctx, player, trader);
    return "The Mystery Trader gave ships.";
  }
  player.mtPartsOwned.push(gift);
  return `The Mystery Trader gave ${gift}. It still needs its tech levels.`;
}

function researchLevels(ctx: TurnContext, player: PlayerState, minerals: number): number {
  const total = FIELDS.reduce((sum, field) => sum + (player.research.level[field] ?? 0), 0);
  const rows = spaceOf(ctx).mysteryTrader.techBoon;
  const row = rows.find((item: { techLevels: number }) => total < item.techLevels) ?? rows[rows.length - 1];
  if (!row) return 1;
  let reward = row.rewards[0]?.reward ?? 1;
  for (const item of row.rewards) {
    if (minerals >= item.mineralsGiven) reward = item.reward;
  }
  return reward;
}

function applyResearch(ctx: TurnContext, player: PlayerState, levels: number): void {
  const rng = eventStream(`${ctx.state.gameSeed}:${ctx.state.year}:mystery-trader:research:${player.num}`);
  const max = ctx.rules.registry.config.maxLevel;
  for (let step = 0; step < levels; step += 1) {
    const field = rng() < 0.75 ? FIELDS[Math.floor(rng() * FIELDS.length)] ?? "energy" : lowestField(player);
    if ((player.research.level[field] ?? 0) >= max) continue;
    player.research.level[field] = (player.research.level[field] ?? 0) + 1;
    player.research.progress[field] = (player.research.progress[field] ?? 0) * 2;
  }
}

function lowestField(player: PlayerState): Field {
  let best: Field = "energy";
  for (const field of FIELDS) {
    if ((player.research.level[field] ?? 0) < (player.research.level[best] ?? 0)) best = field;
  }
  return best;
}

function giftShips(ctx: TurnContext, player: PlayerState, trader: MysteryTrader): void {
  const design = ctx.state.designs.find((item) => item.empireId === String(player.num) && item.kind === "ship" && !item.obsolete)
    ?? ctx.state.designs.find((item) => item.empireId === String(player.num) && item.kind === "ship");
  if (!design) return;
  const planet = ctx.state.planets.find((item) => item.owner === player.num) ?? ctx.state.planets[0];
  if (!planet) return;
  const fleet = spawnFleet(ctx, planet, player.num, design as ShipDesign, 3);
  fleet.x = trader.x;
  fleet.y = trader.y;
  fleet.orbiting = null;
  void designById;
}

function pickReward(ctx: TurnContext, rng: () => number): MysteryTrader["rewardType"] {
  const elapsed = ctx.state.year - ctx.rules.gameConfig.startYear;
  const nonPart = elapsed < 50 ? 0.5 : elapsed < 100 ? 0.3 : 0.2;
  if (rng() < nonPart) return rng() < 1 / 6 ? "ships" : "research";
  const roll = rng();
  if (roll < 0.08) return "genesis";
  if (roll < 0.16) return "jumpGate";
  return "part";
}

function closestTrader(ctx: TurnContext, x: number, y: number): MysteryTrader | undefined {
  const traders = ctx.state.mysteryTrader?.traders ?? [];
  let best: MysteryTrader | undefined;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const trader of traders) {
    const dist = distanceBetween(ctx.state, x, y, trader.x, trader.y);
    if (dist < bestDist) {
      best = trader;
      bestDist = dist;
    }
  }
  return best;
}

function farEdge(ctx: TurnContext, trader: MysteryTrader, rng: () => number): { x: number; y: number } {
  return opposite(ctx, { x: trader.x, y: trader.y }, rng);
}

function edgePoint(ctx: TurnContext, rng: () => number): { x: number; y: number } {
  const edge = ctx.state.size.x;
  const side = Math.floor(rng() * 4);
  const along = Math.floor(rng() * edge);
  if (side === 0) return { x: 0, y: along };
  if (side === 1) return { x: edge - 1, y: along };
  if (side === 2) return { x: along, y: 0 };
  return { x: along, y: edge - 1 };
}

function opposite(ctx: TurnContext, point: { x: number; y: number }, rng?: () => number): { x: number; y: number } {
  const edge = ctx.state.size.x;
  const along = rng ? Math.floor(rng() * edge) : point.y;
  if (point.x <= 1) return { x: edge - 1, y: wrapCoordinate(along, edge) };
  if (point.x >= edge - 2) return { x: 0, y: wrapCoordinate(along, edge) };
  if (point.y <= 1) return { x: wrapCoordinate(rng ? along : point.x, edge), y: edge - 1 };
  return { x: wrapCoordinate(rng ? along : point.x, edge), y: 0 };
}

function note(ctx: TurnContext, type: string, text: string): void {
  const message = mysteryTraderMessage(type, text);
  emit(ctx, message.type, "all", { text: message.text });
}
