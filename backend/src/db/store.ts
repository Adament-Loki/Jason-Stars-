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
    return removed;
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
