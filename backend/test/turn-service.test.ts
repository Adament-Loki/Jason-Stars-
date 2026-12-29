import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { describe, it } from "node:test";
import {
  defaultGameSettings,
  personaFor,
  type GameSettings,
  type Seat,
} from "@jason-stars/contracts";
import { defaultRace, racePublicSummary, raceToJson } from "@jason-stars/engine/race";
import { loadGameConfig } from "../src/game-config.js";
import { openDatabase } from "../src/db/open.js";
import { migrate } from "../src/db/migrate.js";
import { SqliteGameStore } from "../src/db/store.js";
import { createUniverseServer } from "../src/server.js";

const config = loadGameConfig();

describe("turn service", () => {
  it("submits, plays AI seats, and advances the year once", async () => {
    await withServer(async (base) => {
      const created = await json(await fetch(`${base}/api/games`, post(gameBody())));
      const view = await json(await fetch(`${base}/api/games/${created.id}/view?draft=1`));
      assert.equal(view.year, 2400);
      assert.equal(view.schema, "playerView");
      assert.equal(view.draft.submitted, false);

      const held = await json(await fetch(`${base}/api/games/${created.id}/orders`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ops: [], draftVersion: 0 }),
      }));
      assert.equal(held.draftVersion, 1);

      const first = await json(await fetch(`${base}/api/games/${created.id}/submit`, post({ year: 2400 })));
      assert.equal(first.generated, true);
      assert.equal(first.status.year, 2401);

      const again = await json(await fetch(`${base}/api/games/${created.id}/submit`, post({ year: 2400 })));
      assert.equal(again.generated, false);
      assert.equal(again.status.year, 2401);

      const next = await json(await fetch(`${base}/api/games/${created.id}/view`));
      assert.equal(next.year, 2401);
      const history = await json(await fetch(`${base}/api/games/${created.id}/view?year=2400`));
      assert.equal(history.year, 2400);
      const listed = await json(await fetch(`${base}/api/games`));
      assert.equal(listed[0].year, 2401);
    });
  });

  it("lets the human unsubmit before generation and does not generate without a human submit", async () => {
    await withServer(async (base, store) => {
      const created = await json(await fetch(`${base}/api/games`, post(gameBody())));
      store.putOrders({
        gameId: created.id,
        year: 2400,
        seat: 2,
        ordersJson: JSON.stringify({
          schema: "turnOrders",
          schemaVersion: 1,
          gameId: created.id,
          year: 2400,
          playerNum: 2,
          expectedStateVersion: 0,
          ops: [],
          submitted: true,
        }),
        submitted: true,
        draftVersion: 0,
        updatedAt: new Date().toISOString(),
      });
      const waiting = await json(await fetch(`${base}/api/games/${created.id}/status`));
      assert.equal(waiting.year, 2400);
      assert.equal(waiting.submitted, false);

      store.putOrders({
        gameId: created.id,
        year: 2400,
        seat: 1,
        ordersJson: JSON.stringify({
          schema: "turnOrders",
          schemaVersion: 1,
          gameId: created.id,
          year: 2400,
          playerNum: 1,
          expectedStateVersion: 0,
          ops: [],
          submitted: true,
        }),
        submitted: true,
        draftVersion: 0,
        updatedAt: new Date().toISOString(),
      });
      const undone = await json(await fetch(`${base}/api/games/${created.id}/unsubmit`, { method: "POST" }));
      assert.equal(undone.submitted, false);
      assert.equal(undone.year, 2400);

      const submitted = await json(await fetch(`${base}/api/games/${created.id}/submit`, post({ year: 2400 })));
      assert.equal(submitted.status.year, 2401);
    });
  });

  it("upgrades a launcher game that has no stored state", async () => {
    const db = openDatabase(":memory:");
    migrate(db);
    const store = new SqliteGameStore(db);
    try {
      await withServer(async (base) => {
        const created = await json(await fetch(`${base}/api/games`, post(gameBody())));
        const id = created.id as string;
        db.prepare("DELETE FROM game_states WHERE game_id = ?").run(id);
        db.prepare("DELETE FROM game_views WHERE game_id = ?").run(id);
        assert.equal(store.getState(id), undefined);
        const opened = await fetch(`${base}/api/games/${id}/open`, { method: "POST" });
        assert.equal(opened.status, 200);
        const view = await json(await fetch(`${base}/api/games/${id}/view`));
        assert.equal(view.year, 2400);
        assert.ok(store.getState(id));
        const game = store.getGame(id);
        assert.equal(game?.name, "First light");
      }, store);
    } finally {
      db.close();
    }
  });

  it("stores and returns route and production estimates for owned objects", async () => {
    await withServer(async (base) => {
      const created = await json(await fetch(`${base}/api/games`, post(gameBody())));
      const view = await json(await fetch(`${base}/api/games/${created.id}/view`));
      const fleet = view.fleets.find((item: { owned: boolean }) => item.owned);
      const planet = view.planets.find((item: { owned: boolean }) => item.owned);
      assert.ok(fleet);
      assert.ok(planet);
      const route = await json(await fetch(`${base}/api/games/${created.id}/estimates/route`, post({ fleetId: fleet.id })));
      assert.equal(typeof route.years, "number");
      const production = await json(await fetch(`${base}/api/games/${created.id}/estimates/production`, post({ planetId: planet.id })));
      assert.equal(typeof production.years, "number");
      const scores = await json(await fetch(`${base}/api/games/${created.id}/scores`));
      assert.ok(Array.isArray(scores));
      const messages = await json(await fetch(`${base}/api/games/${created.id}/messages`));
      assert.ok(Array.isArray(messages));
    });
  });
});

async function withServer(
  run: (base: string, store: ReturnType<typeof createUniverseServer>["gameStore"]) => Promise<void>,
  store?: ReturnType<typeof createUniverseServer>["gameStore"],
): Promise<void> {
  const started = createUniverseServer(store ? { gameStore: store } : {});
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

function humanSeat(num: number): Seat {
  return seat(num, "human");
}

function aiSeat(num: number): Seat {
  return seat(num, "ai");
}

function seat(num: number, kind: "human" | "ai"): Seat {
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
  };
}

function post(body: unknown): RequestInit {
  return { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
}

async function json(response: Response): Promise<any> {
  return response.json();
}
