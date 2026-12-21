import { createHash } from "node:crypto";
import type { GameState, PlayerView, TurnOrders } from "@jason-stars/contracts";
import { generateTurn, type RulesBundle } from "@jason-stars/engine/game";
import type { GameStore } from "./db/store.js";

export type PlayExport = {
  year: number;
  status: string;
  states: { year: number; stateVersion: number; rulesVersion: string; state: unknown }[];
  orders: { year: number; seat: number; submitted: boolean; draftVersion: number; updatedAt: string; orders: unknown }[];
  views: { year: number; seat: number; view: unknown }[];
  events: { year: number; seq: number; event: unknown }[];
  battles: { year: number; battleId: string; battle: unknown }[];
  aiMemory: { seat: number; memory: unknown }[];
};

export function stateHash(state: unknown): string {
  return createHash("sha256").update(canonical(state)).digest("hex");
}

function canonical(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) sorted[key] = sortKeys((value as Record<string, unknown>)[key]);
    return sorted;
  }
  return value;
}

export function exportPlay(store: GameStore, gameId: string): PlayExport | undefined {
  const states = store.listStates(gameId);
  if (states.length === 0) return undefined;
  const latest = states[states.length - 1]!;
  const game = store.getGame(gameId);
  return {
    year: game?.year ?? latest.year,
    status: game?.status ?? "active",
    states: states.map((row) => ({
      year: row.year,
      stateVersion: row.stateVersion,
      rulesVersion: row.rulesVersion,
      state: JSON.parse(row.stateJson) as unknown,
    })),
    orders: store.listAllOrders(gameId).map((row) => ({
      year: row.year,
      seat: row.seat,
      submitted: row.submitted,
      draftVersion: row.draftVersion,
      updatedAt: row.updatedAt,
      orders: JSON.parse(row.ordersJson) as unknown,
    })),
    views: store.listViews(gameId).map((row) => ({
      year: row.year,
      seat: row.seat,
      view: JSON.parse(row.viewJson) as unknown,
    })),
    events: store.listAllEvents(gameId).map((row) => ({
      year: row.year,
      seq: row.seq,
      event: JSON.parse(row.eventJson) as unknown,
    })),
    battles: store.listBattles(gameId).map((row) => ({
      year: row.year,
      battleId: row.battleId,
      battle: JSON.parse(row.battleJson) as unknown,
    })),
    aiMemory: store.listAiMemory(gameId).map((row) => ({
      seat: row.seat,
      memory: JSON.parse(row.memoryJson) as unknown,
    })),
  };
}

export function validatePlay(play: unknown): { ok: true; play: PlayExport } | { ok: false; message: string } {
  if (!isRecord(play)) return { ok: false, message: "Play data must be an object." };
  if (typeof play.year !== "number" || typeof play.status !== "string") {
    return { ok: false, message: "Play data needs a year and a status." };
  }
  if (!Array.isArray(play.states) || play.states.length === 0) {
    return { ok: false, message: "Play data needs at least one stored state." };
  }
  for (const key of ["orders", "views", "events", "battles", "aiMemory"] as const) {
    if (!Array.isArray(play[key])) return { ok: false, message: `Play data needs a ${key} list.` };
  }
  const years = play.states.map((row) => (isRecord(row) && typeof row.year === "number" ? row.year : NaN));
  if (years.some((year) => !Number.isInteger(year))) return { ok: false, message: "Each stored state needs a year." };
  if (!years.includes(play.year)) return { ok: false, message: "Play year must match a stored state." };
  return { ok: true, play: play as PlayExport };
}

export function restorePlay(store: GameStore, gameId: string, play: PlayExport): void {
  for (const row of play.states) {
    if (!isRecord(row) || typeof row.year !== "number" || typeof row.stateVersion !== "number" || typeof row.rulesVersion !== "string") {
      throw new Error("A stored state is incomplete.");
    }
    const state = rewriteGameId(row.state, gameId) as GameState;
    store.putState({
      gameId,
      year: row.year,
      stateVersion: row.stateVersion,
      stateJson: JSON.stringify(state),
      rulesVersion: row.rulesVersion,
    });
  }
  for (const row of play.orders) {
    if (!isRecord(row) || typeof row.year !== "number" || typeof row.seat !== "number") {
      throw new Error("A stored order is incomplete.");
    }
    const orders = rewriteGameId(row.orders, gameId) as TurnOrders;
    store.putOrders({
      gameId,
      year: row.year,
      seat: row.seat,
      ordersJson: JSON.stringify(orders),
      submitted: row.submitted === true,
      draftVersion: typeof row.draftVersion === "number" ? row.draftVersion : 0,
      updatedAt: typeof row.updatedAt === "string" ? row.updatedAt : new Date().toISOString(),
    });
  }
  for (const row of play.views) {
    if (!isRecord(row) || typeof row.year !== "number" || typeof row.seat !== "number") {
      throw new Error("A stored view is incomplete.");
    }
    const view = rewriteGameId(row.view, gameId) as PlayerView;
    store.putView({
      gameId,
      year: row.year,
      seat: row.seat,
      viewJson: JSON.stringify(view),
    });
  }
  const eventsByYear = new Map<number, { gameId: string; year: number; seq: number; eventJson: string }[]>();
  for (const row of play.events) {
    if (!isRecord(row) || typeof row.year !== "number" || typeof row.seq !== "number") {
      throw new Error("A stored event is incomplete.");
    }
    const list = eventsByYear.get(row.year) ?? [];
    list.push({ gameId, year: row.year, seq: row.seq, eventJson: JSON.stringify(row.event) });
    eventsByYear.set(row.year, list);
  }
  for (const events of eventsByYear.values()) store.putEvents(events);
  store.putBattles(play.battles.map((row) => {
    if (!isRecord(row) || typeof row.year !== "number" || typeof row.battleId !== "string") {
      throw new Error("A stored battle is incomplete.");
    }
    return { gameId, year: row.year, battleId: row.battleId, battleJson: JSON.stringify(row.battle) };
  }));
  for (const row of play.aiMemory) {
    if (!isRecord(row) || typeof row.seat !== "number") throw new Error("AI memory is incomplete.");
    store.putAiMemory(gameId, row.seat, JSON.stringify(row.memory ?? {}));
  }
  store.setGameProgress(gameId, play.year, play.status);
}

export function replaySavedOrders(
  store: GameStore,
  gameId: string,
  rules: RulesBundle,
): { year: number; hash: string }[] {
  const states = store.listStates(gameId);
  if (states.length === 0) throw new Error("No stored states to replay.");
  const hashes: { year: number; hash: string }[] = [];
  let state = JSON.parse(states[0]!.stateJson) as GameState;
  hashes.push({ year: state.year, hash: stateHash(state) });
  for (let index = 0; index < states.length - 1; index += 1) {
    const current = states[index]!;
    const next = states[index + 1]!;
    const orders = store.listOrders(gameId, current.year).filter((row) => row.submitted);
    const bySeat: Record<number, TurnOrders> = {};
    for (const row of orders) bySeat[row.seat] = JSON.parse(row.ordersJson) as TurnOrders;
    const result = generateTurn(state, bySeat, rules);
    const replayed = stateHash(result.state);
    const stored = stateHash(JSON.parse(next.stateJson));
    if (replayed !== stored) {
      throw new Error(`Replay diverged at year ${next.year}.`);
    }
    state = result.state;
    hashes.push({ year: state.year, hash: replayed });
  }
  return hashes;
}

function rewriteGameId(value: unknown, gameId: string): unknown {
  if (!isRecord(value)) return value;
  if (typeof value.gameId === "string") return { ...value, gameId };
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
