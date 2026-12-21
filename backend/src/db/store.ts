import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";

export type SeatKind = "human" | "ai";

export type StoredSeat = {
  num: number;
  kind: SeatKind;
  aiJson: string | null;
  raceSnapshotJson: string;
  raceMetaJson: string;
  raceSourceJson: string;
  team: string | null;
  alliance: string | null;
  color: string;
};

export type StoredGame = {
  id: string;
  name: string;
  status: string;
  year: number;
  settingsJson: string;
  universeJson: string;
  diplomacyJson: string;
  rulesVersion: string;
  createdAt: string;
  updatedAt: string;
  lastOpenedAt: string | null;
  seats: StoredSeat[];
};

export type NewGame = {
  id?: string;
  name: string;
  status: string;
  year: number;
  settingsJson: string;
  universeJson: string;
  diplomacyJson: string;
  rulesVersion: string;
  seats: StoredSeat[];
};

export type StoredRace = {
  id: string;
  name: string;
  plural: string;
  prt: string;
  portrait: number;
  sigil: number;
  handicapPoints: number;
  locked: boolean;
  envelopeJson: string;
  createdAt: string;
  updatedAt: string;
};

export type NewRace = Omit<StoredRace, "id" | "createdAt" | "updatedAt"> & { id?: string };

export type StoredGameState = {
  gameId: string;
  year: number;
  stateVersion: number;
  stateJson: string;
  rulesVersion: string;
};

export type StoredOrders = {
  gameId: string;
  year: number;
  seat: number;
  ordersJson: string;
  submitted: boolean;
  draftVersion: number;
  updatedAt: string;
};

export type StoredView = {
  gameId: string;
  year: number;
  seat: number;
  viewJson: string;
};

export type StoredGameEvent = {
  gameId: string;
  year: number;
  seq: number;
  eventJson: string;
};

export type StoredGameBattle = {
  gameId: string;
  year: number;
  battleId: string;
  battleJson: string;
};

export type TurnCommit = {
  gameId: string;
  year: number;
  status: string;
  state: StoredGameState;
  views: StoredView[];
  events: StoredGameEvent[];
  battles: StoredGameBattle[];
};

export interface GameStore {
  listGames(): StoredGame[];
  getGame(id: string): StoredGame | undefined;
  createGame(game: NewGame): StoredGame;
  deleteGame(id: string): boolean;
  touchGame(id: string): StoredGame | undefined;
  lastOpened(): StoredGame | undefined;
  listRaces(): StoredRace[];
  getRace(id: string): StoredRace | undefined;
  putRace(race: NewRace): StoredRace;
  deleteRace(id: string): boolean;
  putRulesBundle(hash: string, body: string): void;
  getRulesBundle(hash: string): string | undefined;
  getState(gameId: string, year?: number): StoredGameState | undefined;
  putState(state: StoredGameState): void;
  getOrders(gameId: string, year: number, seat: number): StoredOrders | undefined;
  listOrders(gameId: string, year: number): StoredOrders[];
  putOrders(orders: StoredOrders): void;
  getView(gameId: string, year: number, seat: number): StoredView | undefined;
  putView(view: StoredView): void;
  listEvents(gameId: string, year: number): StoredGameEvent[];
  putEvents(events: StoredGameEvent[]): void;
  getBattle(gameId: string, battleId: string): StoredGameBattle | undefined;
  putBattles(battles: StoredGameBattle[]): void;
  getAiMemory(gameId: string, seat: number): string | undefined;
  putAiMemory(gameId: string, seat: number, memoryJson: string): void;
  commitTurn(commit: TurnCommit): void;
  listStates(gameId: string): StoredGameState[];
  listAllOrders(gameId: string): StoredOrders[];
  listViews(gameId: string): StoredView[];
  listAllEvents(gameId: string): StoredGameEvent[];
  listBattles(gameId: string): StoredGameBattle[];
  listAiMemory(gameId: string): { seat: number; memoryJson: string }[];
  setGameProgress(gameId: string, year: number, status: string): void;
}

const LAST_OPENED = "lastOpenedGameId";

export class SqliteGameStore implements GameStore {
  constructor(private readonly db: Database.Database) {}

  listGames(): StoredGame[] {
    const rows = this.db.prepare(
      `SELECT * FROM games ORDER BY last_opened_at IS NULL, last_opened_at DESC, created_at DESC`,
    ).all() as GameRow[];
    return rows.map((row) => this.hydrate(row));
  }

  getGame(id: string): StoredGame | undefined {
    const row = this.db.prepare("SELECT * FROM games WHERE id = ?").get(id) as GameRow | undefined;
    return row ? this.hydrate(row) : undefined;
  }

  createGame(game: NewGame): StoredGame {
    const id = game.id ?? randomUUID();
    const now = new Date().toISOString();
    const write = this.db.transaction(() => {
      this.db.prepare(
        `INSERT INTO games (id, name, status, year, settings_json, universe_json, diplomacy_json, rules_version, created_at, updated_at, last_opened_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      ).run(id, game.name, game.status, game.year, game.settingsJson, game.universeJson, game.diplomacyJson, game.rulesVersion, now, now);
      const insertSeat = this.db.prepare(
        `INSERT INTO game_seats (game_id, num, kind, ai_json, race_snapshot_json, race_meta_json, race_source_json, team, alliance, color)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const seat of game.seats) {
        insertSeat.run(id, seat.num, seat.kind, seat.aiJson, seat.raceSnapshotJson, seat.raceMetaJson, seat.raceSourceJson, seat.team, seat.alliance, seat.color);
      }
    });
    write();
    const stored = this.getGame(id);
    if (!stored) throw new Error("game was not stored");
    return stored;
  }

  putRulesBundle(hash: string, body: string): void {
    this.db.prepare("INSERT INTO rules_bundles (hash, body) VALUES (?, ?) ON CONFLICT(hash) DO NOTHING").run(hash, body);
  }

  getRulesBundle(hash: string): string | undefined {
    const row = this.db.prepare("SELECT body FROM rules_bundles WHERE hash = ?").get(hash) as { body: string } | undefined;
    return row?.body;
  }

  deleteGame(id: string): boolean {
    const result = this.db.prepare("DELETE FROM games WHERE id = ?").run(id);
    if (this.meta(LAST_OPENED) === id) this.db.prepare("DELETE FROM app_meta WHERE key = ?").run(LAST_OPENED);
    return result.changes > 0;
  }

  getState(gameId: string, year?: number): StoredGameState | undefined {
    const row = year === undefined
      ? this.db.prepare("SELECT * FROM game_states WHERE game_id = ? ORDER BY year DESC LIMIT 1").get(gameId) as StateRow | undefined
      : this.db.prepare("SELECT * FROM game_states WHERE game_id = ? AND year = ?").get(gameId, year) as StateRow | undefined;
    return row ? stateFromRow(row) : undefined;
  }

  putState(state: StoredGameState): void {
    this.db.prepare(
      `INSERT INTO game_states (game_id, year, state_version, state_json, rules_version)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(game_id, year) DO UPDATE SET
         state_version = excluded.state_version, state_json = excluded.state_json, rules_version = excluded.rules_version`,
    ).run(state.gameId, state.year, state.stateVersion, state.stateJson, state.rulesVersion);
  }

  getOrders(gameId: string, year: number, seat: number): StoredOrders | undefined {
    const row = this.db.prepare("SELECT * FROM game_orders WHERE game_id = ? AND year = ? AND seat = ?").get(gameId, year, seat) as OrdersRow | undefined;
    return row ? ordersFromRow(row) : undefined;
  }

  listOrders(gameId: string, year: number): StoredOrders[] {
    const rows = this.db.prepare("SELECT * FROM game_orders WHERE game_id = ? AND year = ? ORDER BY seat").all(gameId, year) as OrdersRow[];
    return rows.map(ordersFromRow);
  }

  putOrders(orders: StoredOrders): void {
    this.db.prepare(
      `INSERT INTO game_orders (game_id, year, seat, orders_json, submitted, draft_version, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(game_id, year, seat) DO UPDATE SET
         orders_json = excluded.orders_json, submitted = excluded.submitted,
         draft_version = excluded.draft_version, updated_at = excluded.updated_at`,
    ).run(orders.gameId, orders.year, orders.seat, orders.ordersJson, orders.submitted ? 1 : 0, orders.draftVersion, orders.updatedAt);
  }

  getView(gameId: string, year: number, seat: number): StoredView | undefined {
    const row = this.db.prepare("SELECT * FROM game_views WHERE game_id = ? AND year = ? AND seat = ?").get(gameId, year, seat) as ViewRow | undefined;
    return row ? { gameId: row.game_id, year: row.year, seat: row.seat, viewJson: row.view_json } : undefined;
  }

  putView(view: StoredView): void {
    this.db.prepare(
      `INSERT INTO game_views (game_id, year, seat, view_json) VALUES (?, ?, ?, ?)
       ON CONFLICT(game_id, year, seat) DO UPDATE SET view_json = excluded.view_json`,
    ).run(view.gameId, view.year, view.seat, view.viewJson);
  }

  listEvents(gameId: string, year: number): StoredGameEvent[] {
    const rows = this.db.prepare("SELECT * FROM game_events WHERE game_id = ? AND year = ? ORDER BY seq").all(gameId, year) as EventRow[];
    return rows.map((row) => ({ gameId: row.game_id, year: row.year, seq: row.seq, eventJson: row.event_json }));
  }

  putEvents(events: StoredGameEvent[]): void {
    const insert = this.db.prepare(
      `INSERT INTO game_events (game_id, year, seq, event_json) VALUES (?, ?, ?, ?)
       ON CONFLICT(game_id, year, seq) DO UPDATE SET event_json = excluded.event_json`,
    );
    for (const event of events) insert.run(event.gameId, event.year, event.seq, event.eventJson);
  }

  getBattle(gameId: string, battleId: string): StoredGameBattle | undefined {
    const row = this.db.prepare("SELECT * FROM game_battles WHERE game_id = ? AND battle_id = ?").get(gameId, battleId) as BattleRow | undefined;
    return row ? { gameId: row.game_id, year: row.year, battleId: row.battle_id, battleJson: row.battle_json } : undefined;
  }

  putBattles(battles: StoredGameBattle[]): void {
    const insert = this.db.prepare(
      `INSERT INTO game_battles (game_id, year, battle_id, battle_json) VALUES (?, ?, ?, ?)
       ON CONFLICT(game_id, battle_id) DO UPDATE SET year = excluded.year, battle_json = excluded.battle_json`,
    );
    for (const battle of battles) insert.run(battle.gameId, battle.year, battle.battleId, battle.battleJson);
  }

  getAiMemory(gameId: string, seat: number): string | undefined {
    const row = this.db.prepare("SELECT memory_json FROM ai_memory WHERE game_id = ? AND seat = ?").get(gameId, seat) as { memory_json: string } | undefined;
    return row?.memory_json;
  }

  putAiMemory(gameId: string, seat: number, memoryJson: string): void {
    this.db.prepare(
      `INSERT INTO ai_memory (game_id, seat, memory_json) VALUES (?, ?, ?)
       ON CONFLICT(game_id, seat) DO UPDATE SET memory_json = excluded.memory_json`,
    ).run(gameId, seat, memoryJson);
  }

  commitTurn(commit: TurnCommit): void {
    const write = this.db.transaction(() => {
      this.putState(commit.state);
      for (const view of commit.views) this.putView(view);
      this.putEvents(commit.events);
      this.putBattles(commit.battles);
      const now = new Date().toISOString();
      this.db.prepare("UPDATE games SET year = ?, status = ?, updated_at = ? WHERE id = ?").run(commit.year, commit.status, now, commit.gameId);
    });
    write();
  }

  listStates(gameId: string): StoredGameState[] {
    const rows = this.db.prepare("SELECT * FROM game_states WHERE game_id = ? ORDER BY year").all(gameId) as StateRow[];
    return rows.map(stateFromRow);
  }

  listAllOrders(gameId: string): StoredOrders[] {
    const rows = this.db.prepare("SELECT * FROM game_orders WHERE game_id = ? ORDER BY year, seat").all(gameId) as OrdersRow[];
    return rows.map(ordersFromRow);
  }

  listViews(gameId: string): StoredView[] {
    const rows = this.db.prepare("SELECT * FROM game_views WHERE game_id = ? ORDER BY year, seat").all(gameId) as ViewRow[];
    return rows.map((row) => ({ gameId: row.game_id, year: row.year, seat: row.seat, viewJson: row.view_json }));
  }

  listAllEvents(gameId: string): StoredGameEvent[] {
    const rows = this.db.prepare("SELECT * FROM game_events WHERE game_id = ? ORDER BY year, seq").all(gameId) as EventRow[];
    return rows.map((row) => ({ gameId: row.game_id, year: row.year, seq: row.seq, eventJson: row.event_json }));
  }

  listBattles(gameId: string): StoredGameBattle[] {
    const rows = this.db.prepare("SELECT * FROM game_battles WHERE game_id = ? ORDER BY year, battle_id").all(gameId) as BattleRow[];
    return rows.map((row) => ({ gameId: row.game_id, year: row.year, battleId: row.battle_id, battleJson: row.battle_json }));
  }

  listAiMemory(gameId: string): { seat: number; memoryJson: string }[] {
    const rows = this.db.prepare("SELECT seat, memory_json FROM ai_memory WHERE game_id = ? ORDER BY seat").all(gameId) as { seat: number; memory_json: string }[];
    return rows.map((row) => ({ seat: row.seat, memoryJson: row.memory_json }));
  }

  setGameProgress(gameId: string, year: number, status: string): void {
    this.db.prepare("UPDATE games SET year = ?, status = ?, updated_at = ? WHERE id = ?").run(year, status, new Date().toISOString(), gameId);
  }

  touchGame(id: string): StoredGame | undefined {
    const now = new Date().toISOString();
    const result = this.db.prepare("UPDATE games SET last_opened_at = ?, updated_at = ? WHERE id = ?").run(now, now, id);
    if (result.changes === 0) return undefined;
    this.db.prepare(
      `INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    ).run(LAST_OPENED, id);
    return this.getGame(id);
  }

  lastOpened(): StoredGame | undefined {
    const id = this.meta(LAST_OPENED);
    return id ? this.getGame(id) : undefined;
  }

  listRaces(): StoredRace[] {
    const rows = this.db.prepare("SELECT * FROM races ORDER BY name, id").all() as RaceRow[];
    return rows.map(raceFromRow);
  }

  getRace(id: string): StoredRace | undefined {
    const row = this.db.prepare("SELECT * FROM races WHERE id = ?").get(id) as RaceRow | undefined;
    return row ? raceFromRow(row) : undefined;
  }

  putRace(race: NewRace): StoredRace {
    const id = race.id ?? randomUUID();
    const now = new Date().toISOString();
    const existing = this.getRace(id);
    this.db.prepare(
      `INSERT INTO races (id, name, plural, prt, portrait, sigil, handicap_points, locked, envelope_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name, plural = excluded.plural, prt = excluded.prt, portrait = excluded.portrait,
         sigil = excluded.sigil, handicap_points = excluded.handicap_points, locked = excluded.locked,
         envelope_json = excluded.envelope_json, updated_at = excluded.updated_at`,
    ).run(
      id, race.name, race.plural, race.prt, race.portrait, race.sigil, race.handicapPoints, race.locked ? 1 : 0,
      race.envelopeJson, existing?.createdAt ?? now, now,
    );
    const stored = this.getRace(id);
    if (!stored) throw new Error("race was not stored");
    return stored;
  }

  deleteRace(id: string): boolean {
    return this.db.prepare("DELETE FROM races WHERE id = ?").run(id).changes > 0;
  }

  private hydrate(row: GameRow): StoredGame {
    const seats = this.db.prepare("SELECT * FROM game_seats WHERE game_id = ? ORDER BY num").all(row.id) as SeatRow[];
    return {
      id: row.id,
      name: row.name,
      status: row.status,
      year: row.year,
      settingsJson: row.settings_json,
      universeJson: row.universe_json,
      diplomacyJson: row.diplomacy_json,
      rulesVersion: row.rules_version,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      lastOpenedAt: row.last_opened_at,
      seats: seats.map(seatFromRow),
    };
  }

  private meta(key: string): string | undefined {
    const row = this.db.prepare("SELECT value FROM app_meta WHERE key = ?").get(key) as { value: string } | undefined;
    return row?.value;
  }
}

export class MemoryGameStore implements GameStore {
  private readonly games = new Map<string, StoredGame>();
  private readonly races = new Map<string, StoredRace>();
  private readonly bundles = new Map<string, string>();
  private readonly states = new Map<string, StoredGameState>();
  private readonly orders = new Map<string, StoredOrders>();
  private readonly views = new Map<string, StoredView>();
  private readonly events = new Map<string, StoredGameEvent[]>();
  private readonly battles = new Map<string, StoredGameBattle>();
  private readonly memory = new Map<string, string>();
  private lastOpenedId: string | undefined;

  listGames(): StoredGame[] {
    return [...this.games.values()].sort(compareGames).map(cloneGame);
  }

  getGame(id: string): StoredGame | undefined {
    const game = this.games.get(id);
    return game ? cloneGame(game) : undefined;
  }

  createGame(game: NewGame): StoredGame {
    if (game.seats.filter((seat) => seat.kind === "human").length > 1) {
      throw new Error("a game can have at most one human seat");
    }
    const id = game.id ?? randomUUID();
    const now = new Date().toISOString();
    const stored: StoredGame = {
      id,
      name: game.name,
      status: game.status,
      year: game.year,
      settingsJson: game.settingsJson,
      universeJson: game.universeJson,
      diplomacyJson: game.diplomacyJson,
      rulesVersion: game.rulesVersion,
      createdAt: now,
      updatedAt: now,
      lastOpenedAt: null,
      seats: game.seats.map((seat) => ({ ...seat })),
    };
    this.games.set(id, stored);
    return cloneGame(stored);
  }

  putRulesBundle(hash: string, body: string): void {
    if (!this.bundles.has(hash)) this.bundles.set(hash, body);
  }

  getRulesBundle(hash: string): string | undefined {
    return this.bundles.get(hash);
  }

  deleteGame(id: string): boolean {
    const removed = this.games.delete(id);
    if (this.lastOpenedId === id) this.lastOpenedId = undefined;
    for (const key of [...this.states.keys()]) if (key.startsWith(`${id}:`)) this.states.delete(key);
    for (const key of [...this.orders.keys()]) if (key.startsWith(`${id}:`)) this.orders.delete(key);
    for (const key of [...this.views.keys()]) if (key.startsWith(`${id}:`)) this.views.delete(key);
    for (const key of [...this.events.keys()]) if (key.startsWith(`${id}:`)) this.events.delete(key);
    for (const key of [...this.battles.keys()]) if (key.startsWith(`${id}:`)) this.battles.delete(key);
    for (const key of [...this.memory.keys()]) if (key.startsWith(`${id}:`)) this.memory.delete(key);
    return removed;
  }

  getState(gameId: string, year?: number): StoredGameState | undefined {
    if (year !== undefined) {
      const row = this.states.get(`${gameId}:${year}`);
      return row ? { ...row } : undefined;
    }
    let latest: StoredGameState | undefined;
    for (const row of this.states.values()) {
      if (row.gameId !== gameId) continue;
      if (!latest || row.year > latest.year) latest = row;
    }
    return latest ? { ...latest } : undefined;
  }

  putState(state: StoredGameState): void {
    this.states.set(`${state.gameId}:${state.year}`, { ...state });
  }

  getOrders(gameId: string, year: number, seat: number): StoredOrders | undefined {
    const row = this.orders.get(`${gameId}:${year}:${seat}`);
    return row ? { ...row } : undefined;
  }

  listOrders(gameId: string, year: number): StoredOrders[] {
    return [...this.orders.values()]
      .filter((row) => row.gameId === gameId && row.year === year)
      .sort((left, right) => left.seat - right.seat)
      .map((row) => ({ ...row }));
  }

  putOrders(orders: StoredOrders): void {
    this.orders.set(`${orders.gameId}:${orders.year}:${orders.seat}`, { ...orders });
  }

  getView(gameId: string, year: number, seat: number): StoredView | undefined {
    const row = this.views.get(`${gameId}:${year}:${seat}`);
    return row ? { ...row } : undefined;
  }

  putView(view: StoredView): void {
    this.views.set(`${view.gameId}:${view.year}:${view.seat}`, { ...view });
  }

  listEvents(gameId: string, year: number): StoredGameEvent[] {
    return (this.events.get(`${gameId}:${year}`) ?? []).map((row) => ({ ...row }));
  }

  putEvents(events: StoredGameEvent[]): void {
    if (events.length === 0) return;
    const key = `${events[0]?.gameId}:${events[0]?.year}`;
    const current = this.events.get(key) ?? [];
    const next = [...current];
    for (const event of events) {
      const index = next.findIndex((row) => row.seq === event.seq);
      if (index >= 0) next[index] = { ...event };
      else next.push({ ...event });
    }
    next.sort((left, right) => left.seq - right.seq);
    this.events.set(key, next);
  }

  getBattle(gameId: string, battleId: string): StoredGameBattle | undefined {
    const row = this.battles.get(`${gameId}:${battleId}`);
    return row ? { ...row } : undefined;
  }

  putBattles(battles: StoredGameBattle[]): void {
    for (const battle of battles) this.battles.set(`${battle.gameId}:${battle.battleId}`, { ...battle });
  }

  getAiMemory(gameId: string, seat: number): string | undefined {
    return this.memory.get(`${gameId}:${seat}`);
  }

  putAiMemory(gameId: string, seat: number, memoryJson: string): void {
    this.memory.set(`${gameId}:${seat}`, memoryJson);
  }

  commitTurn(commit: TurnCommit): void {
    this.putState(commit.state);
    for (const view of commit.views) this.putView(view);
    this.putEvents(commit.events);
    this.putBattles(commit.battles);
    const game = this.games.get(commit.gameId);
    if (!game) return;
    game.year = commit.year;
    game.status = commit.status;
    game.updatedAt = new Date().toISOString();
  }

  listStates(gameId: string): StoredGameState[] {
    return [...this.states.values()]
      .filter((row) => row.gameId === gameId)
      .sort((left, right) => left.year - right.year)
      .map((row) => ({ ...row }));
  }

  listAllOrders(gameId: string): StoredOrders[] {
    return [...this.orders.values()]
      .filter((row) => row.gameId === gameId)
      .sort((left, right) => left.year - right.year || left.seat - right.seat)
      .map((row) => ({ ...row }));
  }

  listViews(gameId: string): StoredView[] {
    return [...this.views.values()]
      .filter((row) => row.gameId === gameId)
      .sort((left, right) => left.year - right.year || left.seat - right.seat)
      .map((row) => ({ ...row }));
  }

  listAllEvents(gameId: string): StoredGameEvent[] {
    return [...this.events.values()]
      .flat()
      .filter((row) => row.gameId === gameId)
      .sort((left, right) => left.year - right.year || left.seq - right.seq)
      .map((row) => ({ ...row }));
  }

  listBattles(gameId: string): StoredGameBattle[] {
    return [...this.battles.values()]
      .filter((row) => row.gameId === gameId)
      .sort((left, right) => left.year - right.year || left.battleId.localeCompare(right.battleId))
      .map((row) => ({ ...row }));
  }

  listAiMemory(gameId: string): { seat: number; memoryJson: string }[] {
    return [...this.memory.entries()]
      .filter(([key]) => key.startsWith(`${gameId}:`))
      .map(([key, memoryJson]) => ({ seat: Number(key.slice(gameId.length + 1)), memoryJson }))
      .sort((left, right) => left.seat - right.seat);
  }

  setGameProgress(gameId: string, year: number, status: string): void {
    const game = this.games.get(gameId);
    if (!game) return;
    game.year = year;
    game.status = status;
    game.updatedAt = new Date().toISOString();
  }

  touchGame(id: string): StoredGame | undefined {
    const game = this.games.get(id);
    if (!game) return undefined;
    const now = new Date().toISOString();
    game.lastOpenedAt = now;
    game.updatedAt = now;
    this.lastOpenedId = id;
    return cloneGame(game);
  }

  lastOpened(): StoredGame | undefined {
    return this.lastOpenedId ? this.getGame(this.lastOpenedId) : undefined;
  }

  listRaces(): StoredRace[] {
    return [...this.races.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)).map((race) => ({ ...race }));
  }

  getRace(id: string): StoredRace | undefined {
    const race = this.races.get(id);
    return race ? { ...race } : undefined;
  }

  putRace(race: NewRace): StoredRace {
    const id = race.id ?? randomUUID();
    const now = new Date().toISOString();
    const existing = this.races.get(id);
    const stored: StoredRace = {
      id,
      name: race.name,
      plural: race.plural,
      prt: race.prt,
      portrait: race.portrait,
      sigil: race.sigil,
      handicapPoints: race.handicapPoints,
      locked: race.locked,
      envelopeJson: race.envelopeJson,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    this.races.set(id, stored);
    return { ...stored };
  }

  deleteRace(id: string): boolean {
    return this.races.delete(id);
  }
}

type GameRow = {
  id: string;
  name: string;
  status: string;
  year: number;
  settings_json: string;
  universe_json: string;
  diplomacy_json: string;
  rules_version: string;
  created_at: string;
  updated_at: string;
  last_opened_at: string | null;
};

type SeatRow = {
  num: number;
  kind: SeatKind;
  ai_json: string | null;
  race_snapshot_json: string;
  race_meta_json: string;
  race_source_json: string;
  team: string | null;
  alliance: string | null;
  color: string;
};

type RaceRow = {
  id: string;
  name: string;
  plural: string;
  prt: string;
  portrait: number;
  sigil: number;
  handicap_points: number;
  locked: number;
  envelope_json: string;
  created_at: string;
  updated_at: string;
};

type StateRow = { game_id: string; year: number; state_version: number; state_json: string; rules_version: string };
type OrdersRow = { game_id: string; year: number; seat: number; orders_json: string; submitted: number; draft_version: number; updated_at: string };
type ViewRow = { game_id: string; year: number; seat: number; view_json: string };
type EventRow = { game_id: string; year: number; seq: number; event_json: string };
type BattleRow = { game_id: string; year: number; battle_id: string; battle_json: string };

function stateFromRow(row: StateRow): StoredGameState {
  return { gameId: row.game_id, year: row.year, stateVersion: row.state_version, stateJson: row.state_json, rulesVersion: row.rules_version };
}

function ordersFromRow(row: OrdersRow): StoredOrders {
  return {
    gameId: row.game_id,
    year: row.year,
    seat: row.seat,
    ordersJson: row.orders_json,
    submitted: row.submitted === 1,
    draftVersion: row.draft_version,
    updatedAt: row.updated_at,
  };
}

function seatFromRow(row: SeatRow): StoredSeat {
  return {
    num: row.num,
    kind: row.kind,
    aiJson: row.ai_json,
    raceSnapshotJson: row.race_snapshot_json,
    raceMetaJson: row.race_meta_json,
    raceSourceJson: row.race_source_json,
    team: row.team,
    alliance: row.alliance,
    color: row.color,
  };
}

function raceFromRow(row: RaceRow): StoredRace {
  return {
    id: row.id,
    name: row.name,
    plural: row.plural,
    prt: row.prt,
    portrait: row.portrait,
    sigil: row.sigil,
    handicapPoints: row.handicap_points,
    locked: row.locked === 1,
    envelopeJson: row.envelope_json,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function cloneGame(game: StoredGame): StoredGame {
  return { ...game, seats: game.seats.map((seat) => ({ ...seat })) };
}

function compareGames(a: StoredGame, b: StoredGame): number {
  if (a.lastOpenedAt && b.lastOpenedAt) return b.lastOpenedAt.localeCompare(a.lastOpenedAt);
  if (a.lastOpenedAt) return -1;
  if (b.lastOpenedAt) return 1;
  return b.createdAt.localeCompare(a.createdAt);
}
