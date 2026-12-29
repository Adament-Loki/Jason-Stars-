import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { describe, it } from "node:test";
import {
  buildInitialDiplomacy,
  defaultGameSettings,
  personaFor,
  type GameSettings,
  type Seat,
} from "@jason-stars/contracts";
import { createUniverse } from "@jason-stars/engine";
import { defaultRace, racePublicSummary, raceToJson } from "@jason-stars/engine/race";
import { loadGameConfig } from "../src/game-config.js";
import { createUniverseServer } from "../src/server.js";

const config = loadGameConfig();

describe("games api", () => {
  it("creates, lists, opens, exports, imports, and deletes a game", async () => {
    await withServer(async (base, store) => {
      const created = await json(await fetch(`${base}/api/games`, post(gameBody())));
      assert.equal(typeof created.id, "string");
      const listed = await json(await fetch(`${base}/api/games`));
      assert.equal(listed[0].id, created.id);
      const opened = await json(await fetch(`${base}/api/games/${created.id}/open`, { method: "POST" }));
      assert.equal(opened.id, created.id);
      const last = await json(await fetch(`${base}/api/games/last`));
      assert.equal(last.id, created.id);
      const detail = await json(await fetch(`${base}/api/games/${created.id}`));
      assert.deepEqual(detail.settings, settings());
      assert.equal(detail.seats[0].raceSnapshot, undefined);
      const full = await json(await fetch(`${base}/api/games/${created.id}?full=1`));
      assert.equal(typeof full.seats[0].raceSnapshot.name, "string");
      const expected = createUniverse({
        size: "small",
        seed: 7,
        players: 2,
        events: detail.settings.randomEvents,
        density: detail.settings.density,
        playerPositions: detail.settings.playerPositions,
      }).toDocument();
      assert.deepEqual(detail.universe, expected);
      assert.deepEqual(detail.initialDiplomacy, buildInitialDiplomacy(detail.settings, seats()));
      const stored = store.getGame(created.id);
      assert.ok(stored);
      assert.equal(stored.rulesVersion.length, 64);
      assert.equal(typeof store.getRulesBundle(stored.rulesVersion), "string");
      const exported = await json(await fetch(`${base}/api/games/${created.id}/export`));
      assert.equal(exported.schema, "jason-stars.game");
      const imported = await json(await fetch(`${base}/api/games/import`, post(exported)));
      assert.notEqual(imported.id, created.id);
      const removed = await fetch(`${base}/api/games/${created.id}?confirm=1`, { method: "DELETE" });
      assert.equal(removed.status, 200);
    });
  });

  it("rejects bad seats, recomputes handicap, and rolls back", async () => {
    await withServer(async (base, store) => {
      const none = await fetch(`${base}/api/games`, post({ settings: settings(), seats: [aiSeat(1), aiSeat(2)] }));
      assert.equal(none.status, 400);
      const two = await fetch(`${base}/api/games`, post({ settings: settings(), seats: [humanSeat(1), humanSeat(2)] }));
      assert.equal(two.status, 400);
      const clash = await fetch(`${base}/api/games`, post({
        settings: settings(),
        seats: [humanSeat(1, { team: "A", alliance: "1" }), aiSeat(2, { team: "A", alliance: "2" })],
      }));
      assert.equal(clash.status, 400);
      const badRace = humanSeat(1);
      badRace.raceSnapshot = { name: "broken" };
      const failed = await fetch(`${base}/api/games`, post({ settings: settings(), seats: [badRace, aiSeat(2)] }));
      assert.equal(failed.status, 400);
      assert.equal(store.listGames().length, 0);

      const lying = humanSeat(1);
      lying.raceMeta = { ...lying.raceMeta, handicapPoints: 999 };
      const created = await json(await fetch(`${base}/api/games`, post({ settings: settings(), seats: [lying, aiSeat(2)] })));
      const full = await json(await fetch(`${base}/api/games/${created.id}?full=1`));
      assert.equal(full.seats[0].raceMeta.handicapPoints, racePublicSummary(defaultRace()).handicapPoints);
    });
  });

  it("serves the game config used for victory defaults", async () => {
    await withServer(async (base) => {
      const served = await json(await fetch(`${base}/api/game-config`));
      assert.deepEqual(served.victoryDefaults, config.victoryDefaults);
      assert.deepEqual(served.victoryRanges, config.victoryRanges);
    });
  });

  it("stores a race envelope and recomputes an unlocked handicap", async () => {
    await withServer(async (base) => {
      const race = defaultRace();
      const summary = racePublicSummary(race);
      const saved = await json(await fetch(`${base}/api/races`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          schema: "raceFile",
          meta: { ...summary, formatVersion: 2, locked: false, handicapPoints: 3 },
          race: raceToJson(race),
        }),
      }));
      assert.equal(saved.handicapPoints, summary.handicapPoints);
      const listed = await json(await fetch(`${base}/api/races`));
      assert.equal(listed.length, 1);
    });
  });
});

async function withServer(run: (base: string, store: ReturnType<typeof createUniverseServer>["gameStore"]) => Promise<void>): Promise<void> {
  const started = createUniverseServer();
  started.server.listen(0, "127.0.0.1");
  await once(started.server, "listening");
  const address = started.server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${address.port}`, started.gameStore);
  } finally {
    started.server.closeAllConnections();
    started.server.close();
    await once(started.server, "close");
  }
}

function gameBody() {
  return { settings: settings(), seats: seats() };
}

function settings(): GameSettings {
  return { ...defaultGameSettings(config), name: "First light", seed: 7, maxPlayers: 2 };
}

function seats(): Seat[] {
  return [humanSeat(1), aiSeat(2)];
}

function humanSeat(num: number, extra: Partial<Seat> = {}): Seat {
  return seat(num, "human", extra);
}

function aiSeat(num: number, extra: Partial<Seat> = {}): Seat {
  return seat(num, "ai", extra);
}

function seat(num: number, kind: "human" | "ai", extra: Partial<Seat> = {}): Seat {
  const race = defaultRace();
  const summary = racePublicSummary(race);
  return {
    num,
    kind,
    ai: kind === "ai" ? { persona: personaFor("balanced") } : null,
    raceSnapshot: raceToJson(race) as unknown as Seat["raceSnapshot"],
    raceMeta: { ...summary },
    raceSource: { kind: "builtin", prt: race.prt },
    team: null,
    alliance: null,
    color: "#88aaff",
    ...extra,
  };
}

function post(body: unknown): RequestInit {
  return { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
}

async function json(response: Response): Promise<any> {
  return response.json();
}
