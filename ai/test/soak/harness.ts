import {
  buildInitialDiplomacy,
  defaultGameSettings,
  personaFor,
  type GameConfig,
  type GameEvent,
  type GameSettings,
  type GameState,
  type Seat,
  type TurnOrders,
} from "@jason-stars/contracts";
import { createUniverse } from "@jason-stars/engine";
import { defaultRace, racePublicSummary, raceToJson } from "@jason-stars/engine/race";
import { createGame, generateTurn, projectView, validateOrders, type RulesBundle } from "@jason-stars/engine/game";
import { playTurn, readMemory, resolveSeatPersona, type AiMemory } from "../../src/index.js";

export type SoakSeat = {
  num: number;
  persona: ReturnType<typeof personaFor>;
  prt?: "HE" | "AR" | "JoAT" | "IL" | "WM";
};

export type SoakResult = {
  state: GameState;
  rejected: { year: number; seat: number; message: string }[];
  genMs: number[];
  events: GameEvent[];
  ordersByYear: Record<number, Record<number, TurnOrders>>;
  planetsAt: Record<number, Record<number, number>>;
  opening: GameState;
};

export function runSoak(options: {
  rules: RulesBundle;
  settings: GameSettings;
  seats: SoakSeat[];
  years: number;
  onYear?: (state: GameState) => void;
}): SoakResult {
  const seats = options.seats.map((seat) => makeSeat(seat, options.settings.seed));
  const universe = createUniverse({
    size: options.settings.size,
    seed: options.settings.seed,
    players: seats.length,
    events: options.settings.randomEvents,
    density: options.settings.density,
    playerPositions: options.settings.playerPositions,
  }).toDocument();
  const opening = createGame({
    settings: options.settings,
    seats,
    initialDiplomacy: buildInitialDiplomacy(options.settings, seats),
    universe,
    rules: options.rules,
  });
  let state = opening;
  const memory = new Map<number, AiMemory>();
  const rejected: SoakResult["rejected"] = [];
  const genMs: number[] = [];
  const events: GameEvent[] = [];
  const ordersByYear: SoakResult["ordersByYear"] = {};
  const planetsAt: SoakResult["planetsAt"] = {};
  for (let step = 0; step < options.years; step += 1) {
    const bySeat: Record<number, TurnOrders> = {};
    for (const seat of state.seats) {
      const view = projectView(state, seat.num, options.rules, { gameId: "soak", includeDerived: true, events: events.filter((event) => event.year === state.year - 1) });
      const persona = resolveSeatPersona(seat.ai?.persona ?? personaFor("balanced"), state.gameSeed, seat.num);
      const played = playTurn({
        view,
        messages: view.messages,
        memory: memory.get(seat.num) ?? readMemory({}),
        persona,
        gameSeed: state.gameSeed,
        size: state.size,
        rules: options.rules,
      });
      const kept = acceptOps(state, played.orders, options.rules, rejected);
      bySeat[seat.num] = kept;
      memory.set(seat.num, played.memory);
    }
    ordersByYear[state.year] = bySeat;
    const started = Date.now();
    const result = generateTurn(state, bySeat, options.rules);
    genMs.push(Date.now() - started);
    state = result.state;
    events.push(...result.events);
    planetsAt[state.year] = planetCounts(state);
    options.onYear?.(state);
  }
  return { state, opening, rejected, genMs, events, ordersByYear, planetsAt };
}

export function replaySoak(rules: RulesBundle, start: GameState, ordersByYear: SoakResult["ordersByYear"]): GameState {
  let state = start;
  const years = Object.keys(ordersByYear).map(Number).sort((a, b) => a - b);
  for (const year of years) {
    const orders = ordersByYear[year];
    if (!orders || state.year !== year) throw new Error(`replay missed year ${year}`);
    state = generateTurn(state, orders, rules).state;
  }
  return state;
}

export function smallSettings(config: GameConfig, seed: number, players: number): GameSettings {
  return {
    ...defaultGameSettings(config, "small"),
    name: "Soak",
    seed,
    maxPlayers: players,
  };
}

function makeSeat(seat: SoakSeat, seed: number): Seat {
  const race = defaultRace(seat.prt ?? "JoAT");
  const summary = racePublicSummary(race);
  return {
    num: seat.num,
    kind: "ai",
    ai: { persona: resolveSeatPersona(seat.persona, seed, seat.num) },
    raceSnapshot: raceToJson(race) as unknown as Seat["raceSnapshot"],
    raceMeta: {
      name: summary.name,
      plural: summary.plural,
      portrait: summary.portrait,
      sigil: summary.sigil,
      handicapPoints: summary.handicapPoints,
      prt: summary.prt,
    },
    raceSource: { kind: "builtin", prt: race.prt },
    team: null,
    alliance: null,
    color: "#88aaff",
  };
}

function acceptOps(
  state: GameState,
  orders: TurnOrders,
  rules: RulesBundle,
  rejected: SoakResult["rejected"],
): TurnOrders {
  const ops = [];
  for (const op of orders.ops) {
    const trial = { ...orders, ops: [...ops, op], submitted: false };
    const messages = validateOrders(state, trial, rules).filter((message) => message.severity === "error");
    if (messages.length > 0) {
      rejected.push({ year: state.year, seat: orders.playerNum, message: messages[0]?.message ?? "rejected" });
      continue;
    }
    ops.push(op);
  }
  return { ...orders, ops, submitted: true };
}

function planetCounts(state: GameState): Record<number, number> {
  const counts: Record<number, number> = {};
  for (const player of state.players) counts[player.num] = 0;
  for (const planet of state.planets) {
    if (planet.owner !== null) counts[planet.owner] = (counts[planet.owner] ?? 0) + 1;
  }
  return counts;
}

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index] ?? 0;
}

export function techTotal(state: GameState, seat: number): number {
  const player = state.players.find((item) => item.num === seat);
  if (!player) return 0;
  return Object.values(player.research.level).reduce((sum, level) => sum + level, 0);
}

export function aggressionOf(events: readonly GameEvent[], seat: number, state?: GameState): number {
  let score = 0;
  for (const event of events) {
    if (event.type === "bombed" && event.payload.player === seat) score += 1;
    if (event.type === "invaded" && event.payload.attacker === seat) score += 1;
  }
  const player = state?.players.find((item) => item.num === seat);
  for (const battle of state?.battles ?? []) {
    if (!battle.audiences.includes(seat)) continue;
    const others = battle.record.players.filter((row) => row.participant && row.num !== seat).map((row) => row.num);
    if (others.some((other) => player?.relations[String(other)] === "enemy")) score += 1;
  }
  return score;
}
