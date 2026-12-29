import type {
  GameEvent,
  GameSettings,
  GameState,
  InitialDiplomacy,
  OrderOp,
  PlayerView,
  Seat,
  TurnOrders,
  Universe,
  ValidationMessage,
} from "@jason-stars/contracts";
import {
  allSeatsIn,
  applyDraft,
  createGame,
  generateTurn,
  loadBundle,
  projectView,
  validateOrders,
  type RulesBundle,
  type RulesFile,
} from "@jason-stars/engine/game";
import { playTurn, readMemory, resolveSeatPersona } from "@jason-stars/ai";
import type { GameStore, StoredGame, StoredOrders } from "./db/store.js";

export type TurnStatus = {
  year: number;
  stateVersion: number;
  status: string;
  submitted: boolean;
  seats: { num: number; name: string; kind: "human" | "ai"; submitted: boolean; status: "active" | "dead" | "resigned" }[];
};

export class TurnError extends Error {
  constructor(
    readonly status: number,
    readonly path: string,
    message: string,
  ) {
    super(message);
  }
}

export function bundleFromBody(body: string): RulesBundle {
  const files = JSON.parse(body) as RulesFile[];
  const libraryFiles = files
    .filter((file) => file.relativePath !== "battle.config.json" && file.relativePath !== "game.config.json" && !file.relativePath.startsWith("battle/plan-templates/"))
    .map((file) => ({ relativePath: file.relativePath, document: file.document }));
  const battle = files.find((file) => file.relativePath === "battle.config.json");
  const game = files.find((file) => file.relativePath === "game.config.json");
  const planTemplates = files
    .filter((file) => file.relativePath.startsWith("battle/plan-templates/"))
    .map((file) => file.document) as RulesBundle["planTemplates"];
  if (!battle || !game) throw new TurnError(500, "rules", "The stored rules bundle is incomplete.");
  const loaded = loadBundle({
    libraryFiles,
    battleConfig: battle.document,
    gameConfig: game.document,
    planTemplates,
  });
  if (!loaded.ok) throw new TurnError(500, "rules", loaded.problems.join("; "));
  return loaded.bundle;
}

export function rulesForGame(store: GameStore, game: StoredGame, current: RulesBundle): RulesBundle {
  if (game.rulesVersion === current.hash) return current;
  const body = store.getRulesBundle(game.rulesVersion);
  if (!body) throw new TurnError(500, "rules", "The rules for this game are missing.");
  return bundleFromBody(body);
}

export function seatsOf(game: StoredGame): Seat[] {
  return game.seats.map((seat) => ({
    num: seat.num,
    kind: seat.kind,
    ai: seat.aiJson ? JSON.parse(seat.aiJson) as Seat["ai"] : null,
    raceSnapshot: JSON.parse(seat.raceSnapshotJson) as Seat["raceSnapshot"],
    raceMeta: JSON.parse(seat.raceMetaJson) as Seat["raceMeta"],
    raceSource: JSON.parse(seat.raceSourceJson) as Seat["raceSource"],
    team: seat.team,
    alliance: seat.alliance,
    color: seat.color,
  }));
}

export function humanSeat(game: StoredGame): number {
  const human = game.seats.find((seat) => seat.kind === "human");
  if (!human) throw new TurnError(400, "seat", "This game has no human seat.");
  return human.num;
}

export function ensureGameState(store: GameStore, game: StoredGame, rules: RulesBundle): GameState {
  const stored = store.getState(game.id);
  if (stored) return JSON.parse(stored.stateJson) as GameState;
  const state = createGame({
    settings: JSON.parse(game.settingsJson) as GameSettings,
    seats: seatsOf(game),
    initialDiplomacy: JSON.parse(game.diplomacyJson) as InitialDiplomacy,
    universe: JSON.parse(game.universeJson) as Universe,
    rules,
  });
  persistOpening(store, game.id, state, rules);
  return state;
}

export function persistOpening(store: GameStore, gameId: string, state: GameState, rules: RulesBundle): void {
  store.putRulesBundle(rules.hash, rules.body);
  store.putState({
    gameId,
    year: state.year,
    stateVersion: state.stateVersion,
    stateJson: JSON.stringify(state),
    rulesVersion: state.rulesVersion,
  });
  for (const seat of state.seats) {
    store.putView({
      gameId,
      year: state.year,
      seat: seat.num,
      viewJson: JSON.stringify(projectView(state, seat.num, rules, { gameId })),
    });
    if (seat.kind === "ai" && store.getAiMemory(gameId, seat.num) === undefined) {
      store.putAiMemory(gameId, seat.num, "{}");
    }
  }
}

export function readState(store: GameStore, gameId: string): GameState {
  const stored = store.getState(gameId);
  if (!stored) throw new TurnError(404, "id", "Game state is missing.");
  return JSON.parse(stored.stateJson) as GameState;
}

export function emptyOrders(gameId: string, state: GameState, seat: number): TurnOrders {
  return {
    schema: "turnOrders",
    schemaVersion: 1,
    gameId,
    year: state.year,
    playerNum: seat,
    expectedStateVersion: state.stateVersion,
    ops: [],
    submitted: false,
  };
}

export function loadOrders(store: GameStore, gameId: string, state: GameState, seat: number): { orders: TurnOrders; draftVersion: number; submitted: boolean } {
  const row = store.getOrders(gameId, state.year, seat);
  if (!row) return { orders: emptyOrders(gameId, state, seat), draftVersion: 0, submitted: false };
  const orders = JSON.parse(row.ordersJson) as TurnOrders;
  return { orders, draftVersion: row.draftVersion, submitted: row.submitted };
}

export function saveOrders(store: GameStore, gameId: string, orders: TurnOrders, draftVersion: number): void {
  const row: StoredOrders = {
    gameId,
    year: orders.year,
    seat: orders.playerNum,
    ordersJson: JSON.stringify(orders),
    submitted: orders.submitted,
    draftVersion,
    updatedAt: new Date().toISOString(),
  };
  store.putOrders(row);
}

export function eventsForView(store: GameStore, gameId: string, year: number): GameEvent[] {
  const previous = store.listEvents(gameId, year - 1).map((row) => JSON.parse(row.eventJson) as GameEvent);
  if (previous.length > 0) return previous;
  return store.listEvents(gameId, year).map((row) => JSON.parse(row.eventJson) as GameEvent);
}

export function liveView(
  store: GameStore,
  gameId: string,
  state: GameState,
  seat: number,
  rules: RulesBundle,
  draft: boolean,
): PlayerView {
  const loaded = loadOrders(store, gameId, state, seat);
  const source = draft ? applyDraft(state, loaded.orders, rules) : state;
  return projectView(source, seat, rules, {
    gameId,
    events: eventsForView(store, gameId, state.year),
    draft: { applied: draft, draftVersion: loaded.draftVersion, submitted: loaded.submitted },
    includeDerived: true,
  });
}

export function draftState(store: GameStore, gameId: string, state: GameState, seat: number, rules: RulesBundle): GameState {
  const loaded = loadOrders(store, gameId, state, seat);
  return applyDraft(state, loaded.orders, rules);
}

export function statusOf(store: GameStore, game: StoredGame, state: GameState): TurnStatus {
  const human = humanSeat(game);
  const loaded = loadOrders(store, game.id, state, human);
  return {
    year: state.year,
    stateVersion: state.stateVersion,
    status: state.status,
    submitted: loaded.submitted,
    seats: state.players.map((player) => {
      const seat = state.seats.find((item) => item.num === player.num);
      const orders = loadOrders(store, game.id, state, player.num);
      return {
        num: player.num,
        name: player.name,
        kind: seat?.kind ?? "ai",
        submitted: orders.submitted,
        status: player.status,
      };
    }),
  };
}

export function replaceOrders(
  store: GameStore,
  gameId: string,
  state: GameState,
  seat: number,
  body: unknown,
  rules: RulesBundle,
): { draftVersion: number; messages: ValidationMessage[] } {
  const loaded = loadOrders(store, gameId, state, seat);
  if (loaded.submitted) throw new TurnError(409, "orders", "Unsubmit before changing orders.");
  if (!isRecord(body) || !Array.isArray(body.ops)) throw new TurnError(400, "orders", "Orders need an ops list.");
  if (typeof body.draftVersion === "number" && body.draftVersion !== loaded.draftVersion) {
    throw new TurnError(409, "draftVersion", "The draft changed. Reload and try again.");
  }
  const orders: TurnOrders = {
    ...emptyOrders(gameId, state, seat),
    ops: body.ops as OrderOp[],
    expectedStateVersion: typeof body.expectedStateVersion === "number" ? body.expectedStateVersion : state.stateVersion,
  };
  if (orders.expectedStateVersion !== state.stateVersion) {
    throw new TurnError(409, "expectedStateVersion", "The turn changed. Reload and try again.");
  }
  const messages = validateOrders(state, orders, rules);
  if (messages.some((message) => message.severity === "error")) {
    throw new TurnError(400, "orders", messages[0]?.message ?? "Those orders are invalid.");
  }
  const draftVersion = loaded.draftVersion + 1;
  saveOrders(store, gameId, orders, draftVersion);
  return { draftVersion, messages };
}

export function appendOps(
  store: GameStore,
  gameId: string,
  state: GameState,
  seat: number,
  body: unknown,
  rules: RulesBundle,
): { draftVersion: number; accepted: number[]; rejected: { index: number; messages: ValidationMessage[] }[] } {
  const loaded = loadOrders(store, gameId, state, seat);
  if (loaded.submitted) throw new TurnError(409, "orders", "Unsubmit before changing orders.");
  if (!isRecord(body) || !Array.isArray(body.ops)) throw new TurnError(400, "ops", "Body needs an ops list.");
  if (typeof body.draftVersion === "number" && body.draftVersion !== loaded.draftVersion) {
    throw new TurnError(409, "draftVersion", "The draft changed. Reload and try again.");
  }
  const accepted: number[] = [];
  const rejected: { index: number; messages: ValidationMessage[] }[] = [];
  const ops = [...loaded.orders.ops];
  body.ops.forEach((op, index) => {
    const trial: TurnOrders = { ...loaded.orders, ops: [...ops, op as OrderOp], year: state.year, expectedStateVersion: state.stateVersion };
    const messages = validateOrders(state, trial, rules).filter((message) => message.path === `ops.${trial.ops.length - 1}` || !message.path);
    if (messages.some((message) => message.severity === "error")) {
      rejected.push({ index, messages });
      return;
    }
    ops.push(op as OrderOp);
    accepted.push(index);
  });
  const draftVersion = loaded.draftVersion + 1;
  saveOrders(store, gameId, { ...loaded.orders, ops, year: state.year, expectedStateVersion: state.stateVersion, submitted: false }, draftVersion);
  return { draftVersion, accepted, rejected };
}

export function validateDraft(
  store: GameStore,
  gameId: string,
  state: GameState,
  seat: number,
  body: unknown,
  rules: RulesBundle,
): { ok: boolean; messages: ValidationMessage[]; preview: PlayerView } {
  const loaded = loadOrders(store, gameId, state, seat);
  const ops = isRecord(body) && Array.isArray(body.ops) ? body.ops as OrderOp[] : loaded.orders.ops;
  const orders: TurnOrders = { ...loaded.orders, ops, year: state.year, expectedStateVersion: state.stateVersion };
  const messages = validateOrders(state, orders, rules);
  const previewState = applyDraft(state, orders, rules);
  return {
    ok: messages.every((message) => message.severity !== "error"),
    messages,
    preview: projectView(previewState, seat, rules, {
      gameId,
      events: eventsForView(store, gameId, state.year),
      draft: { applied: true, draftVersion: loaded.draftVersion, submitted: loaded.submitted },
      includeDerived: true,
    }),
  };
}

export function submitTurn(
  store: GameStore,
  game: StoredGame,
  rules: RulesBundle,
  year: number | undefined,
): { generated: boolean; status: TurnStatus } {
  const state = ensureGameState(store, game, rules);
  if (year !== undefined && year < state.year) {
    return { generated: false, status: statusOf(store, game, state) };
  }
  if (year !== undefined && year !== state.year) {
    throw new TurnError(409, "year", "That year is not open.");
  }
  if (state.status === "finished") throw new TurnError(409, "status", "This game is finished.");
  const human = humanSeat(game);
  const humanPlayer = state.players.find((player) => player.num === human);
  const loaded = loadOrders(store, game.id, state, human);
  if (humanPlayer?.status === "active" && !loaded.submitted) {
    const messages = validateOrders(state, loaded.orders, rules);
    if (messages.some((message) => message.severity === "error")) {
      throw new TurnError(400, "orders", messages[0]?.message ?? "Those orders are invalid.");
    }
    saveOrders(store, game.id, { ...loaded.orders, submitted: true, year: state.year, expectedStateVersion: state.stateVersion }, loaded.draftVersion);
  }
  playAiSeats(store, game, state, rules);
  let generated = generateIfReady(store, game, state, rules);
  let next = readState(store, game.id);
  let guard = 0;
  while (generated && next.status === "active" && next.winners.length === 0 && guard < 500) {
    const humanPlayer = next.players.find((player) => player.num === human);
    if (!humanPlayer || humanPlayer.status === "active") break;
    playAiSeats(store, game, next, rules);
    if (!generateIfReady(store, game, next, rules)) break;
    next = readState(store, game.id);
    guard += 1;
  }
  return { generated, status: statusOf(store, game, next) };
}

export function unsubmitTurn(store: GameStore, game: StoredGame, rules: RulesBundle): TurnStatus {
  const state = ensureGameState(store, game, rules);
  const human = humanSeat(game);
  const loaded = loadOrders(store, game.id, state, human);
  if (loaded.submitted) {
    saveOrders(store, game.id, { ...loaded.orders, submitted: false }, loaded.draftVersion);
  }
  return statusOf(store, game, state);
}

export function keepPlaying(store: GameStore, game: StoredGame, rules: RulesBundle): TurnStatus {
  const state = ensureGameState(store, game, rules);
  if (state.status !== "finished") return statusOf(store, game, state);
  state.status = "active";
  store.putState({
    gameId: game.id,
    year: state.year,
    stateVersion: state.stateVersion,
    stateJson: JSON.stringify(state),
    rulesVersion: state.rulesVersion,
  });
  store.commitTurn({
    gameId: game.id,
    year: state.year,
    status: "active",
    state: {
      gameId: game.id,
      year: state.year,
      stateVersion: state.stateVersion,
      stateJson: JSON.stringify(state),
      rulesVersion: state.rulesVersion,
    },
    views: [],
    events: [],
    battles: [],
  });
  return statusOf(store, game, state);
}

function playAiSeats(store: GameStore, game: StoredGame, state: GameState, rules: RulesBundle): void {
  for (const player of state.players) {
    if (player.status !== "active") continue;
    const seat = state.seats.find((item) => item.num === player.num);
    if (!seat || seat.kind !== "ai") continue;
    const loaded = loadOrders(store, game.id, state, player.num);
    if (loaded.submitted && loaded.orders.year === state.year) continue;
    const view = projectView(state, player.num, rules, {
      gameId: game.id,
      events: eventsForView(store, game.id, state.year),
      includeDerived: true,
    });
    const persona = resolveSeatPersona(seat.ai?.persona ?? { choice: "balanced", axes: { research: 50, expansion: 50, aggression: 40 } }, state.gameSeed, player.num);
    const played = playTurn({
      view,
      messages: view.messages,
      memory: readMemory(parseMemory(store.getAiMemory(game.id, player.num))),
      persona,
      gameSeed: state.gameSeed,
      size: state.size,
      rules,
    });
    const orders = acceptedAiOrders(state, played.orders, rules);
    saveOrders(store, game.id, orders, loaded.draftVersion);
    store.putAiMemory(game.id, player.num, JSON.stringify(played.memory));
  }
}

function acceptedAiOrders(state: GameState, orders: TurnOrders, rules: RulesBundle): TurnOrders {
  const ops: OrderOp[] = [];
  for (const op of orders.ops) {
    const trial: TurnOrders = { ...orders, ops: [...ops, op], submitted: false, year: state.year, expectedStateVersion: state.stateVersion };
    const messages = validateOrders(state, trial, rules).filter((message) => message.severity === "error");
    if (messages.length > 0) continue;
    ops.push(op);
  }
  return { ...orders, ops, submitted: true, year: state.year, expectedStateVersion: state.stateVersion };
}

function parseMemory(raw: string | undefined): unknown {
  if (!raw) return {};
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return {};
  }
}

function generateIfReady(store: GameStore, game: StoredGame, state: GameState, rules: RulesBundle): boolean {
  const human = humanSeat(game);
  const humanPlayer = state.players.find((player) => player.num === human);
  const humanOrders = loadOrders(store, game.id, state, human);
  if (humanPlayer?.status === "active" && !humanOrders.submitted) return false;
  const active = state.players.filter((player) => player.status === "active");
  const orders = active.map((player) => loadOrders(store, game.id, state, player.num).orders);
  if (!allSeatsIn(active, orders)) return false;
  const latest = store.getState(game.id);
  if (!latest || latest.year !== state.year || latest.stateVersion !== state.stateVersion) return false;
  const bySeat: Record<number, TurnOrders> = {};
  for (const row of orders) bySeat[row.playerNum] = row;
  const result = generateTurn(state, bySeat, rules);
  const views = result.state.seats.map((seat) => ({
    gameId: game.id,
    year: result.state.year,
    seat: seat.num,
    viewJson: JSON.stringify(projectView(result.state, seat.num, rules, { gameId: game.id, events: result.events })),
  }));
  store.commitTurn({
    gameId: game.id,
    year: result.state.year,
    status: result.state.status,
    state: {
      gameId: game.id,
      year: result.state.year,
      stateVersion: result.state.stateVersion,
      stateJson: JSON.stringify(result.state),
      rulesVersion: result.state.rulesVersion,
    },
    views,
    events: result.events.map((event) => ({
      gameId: game.id,
      year: event.year,
      seq: event.seq,
      eventJson: JSON.stringify(event),
    })),
    battles: result.state.battles
      .filter((battle) => battle.year === state.year)
      .map((battle) => ({
        gameId: game.id,
        year: battle.year,
        battleId: battle.id,
        battleJson: JSON.stringify(battle),
      })),
  });
  return true;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
