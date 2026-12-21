import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { defaultDbPath, openDatabase } from "../src/db/open.js";
import { migrate } from "../src/db/migrate.js";
import { MemoryGameStore, SqliteGameStore, type GameStore, type NewGame, type NewRace } from "../src/db/store.js";
import { createUniverseServer } from "../src/server.js";

describe("local database", () => {
  it("migrates twice as a no-op", () => {
    const db = openDatabase(":memory:");
    try {
      assert.deepEqual(migrate(db), ["001_init.sql", "002_rules_bundles.sql", "003_turns.sql"]);
      const first = db.prepare("SELECT version, applied_at FROM schema_migrations").all();
      assert.deepEqual(migrate(db), []);
      assert.deepEqual(db.prepare("SELECT version, applied_at FROM schema_migrations").all(), first);
    } finally {
      db.close();
    }
  });

  it("keeps CRUD on the sqlite store and the memory store", () => {
    const db = openDatabase(":memory:");
    migrate(db);
    try {
      exercise(new SqliteGameStore(db));
      exercise(new MemoryGameStore());
    } finally {
      db.close();
    }
  });

  it("cascades seats when a game is deleted", () => {
    const db = openDatabase(":memory:");
    migrate(db);
    try {
      const store = new SqliteGameStore(db);
      const game = store.createGame(sampleGame());
      assert.equal((db.prepare("SELECT COUNT(*) AS n FROM game_seats").get() as { n: number }).n, 2);
      assert.equal(store.deleteGame(game.id), true);
      assert.equal((db.prepare("SELECT COUNT(*) AS n FROM game_seats").get() as { n: number }).n, 0);
    } finally {
      db.close();
    }
  });

  it("sets WAL on a file database and honours JASON_STARS_DB", () => {
    const dir = mkdtempSync(join(tmpdir(), "jason-stars-db-"));
    const path = join(dir, "custom.sqlite");
    const previous = process.env.JASON_STARS_DB;
    process.env.JASON_STARS_DB = path;
    try {
      assert.equal(defaultDbPath(), path);
      const db = openDatabase(defaultDbPath());
      try {
        assert.equal(String(db.pragma("journal_mode", { simple: true })).toLowerCase(), "wal");
        migrate(db);
        const store = new SqliteGameStore(db);
        const created = store.createGame(sampleGame());
        db.close();
        const again = openDatabase(path);
        try {
          migrate(again);
          assert.equal(new SqliteGameStore(again).getGame(created.id)?.name, "First light");
          assert.deepEqual(migrate(again), []);
        } finally {
          again.close();
        }
      } finally {
        try { db.close(); } catch { /* already closed after the restart check */ }
      }
    } finally {
      if (previous === undefined) delete process.env.JASON_STARS_DB;
      else process.env.JASON_STARS_DB = previous;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("opens an in-memory database from the server by default", () => {
    const started = createUniverseServer();
    try {
      assert.equal(started.gameStore.listGames().length, 0);
    } finally {
      started.server.close();
    }
  });
});

function exercise(store: GameStore): void {
  const created = store.createGame(sampleGame());
  assert.equal(store.getGame(created.id)?.seats.length, 2);
  assert.equal(store.listGames()[0]?.id, created.id);
  const opened = store.touchGame(created.id);
  assert.ok(opened?.lastOpenedAt);
  assert.equal(store.lastOpened()?.id, created.id);
  const race = store.putRace(sampleRace());
  assert.equal(store.getRace(race.id)?.name, "Humanoids");
  assert.equal(store.listRaces().length, 1);
  assert.equal(store.deleteRace(race.id), true);
  assert.equal(store.deleteGame(created.id), true);
  assert.equal(store.getGame(created.id), undefined);
}

function sampleGame(): NewGame {
  return {
    name: "First light",
    status: "setup",
    year: 2400,
    settingsJson: "{}",
    universeJson: "{}",
    diplomacyJson: "{}",
    rulesVersion: "scale42",
    seats: [
      seat(1, "human"),
      seat(2, "ai"),
    ],
  };
}

function seat(num: number, kind: "human" | "ai") {
  return {
    num,
    kind,
    aiJson: kind === "ai" ? "{\"persona\":\"balanced\"}" : null,
    raceSnapshotJson: "{}",
    raceMetaJson: "{}",
    raceSourceJson: "{\"kind\":\"new\"}",
    team: null,
    alliance: null,
    color: "#88aaff",
  };
}

function sampleRace(): NewRace {
  return {
    name: "Humanoids",
    plural: "Humanoids",
    prt: "none",
    portrait: 0,
    sigil: 0,
    handicapPoints: 0,
    locked: false,
    envelopeJson: "{\"schema\":\"raceFile\"}",
  };
}
