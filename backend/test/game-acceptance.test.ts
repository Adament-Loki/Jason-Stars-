import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  defaultGameSettings,
  personaFor,
  type GameSettings,
  type GameState,
  type Seat,
} from "@jason-stars/contracts";
import { defaultRace, racePublicSummary, raceToJson } from "@jason-stars/engine/race";
import { loadGameConfig } from "../src/game-config.js";
import { replaySavedOrders, stateHash, type PlayExport } from "../src/game-play.js";
import { loadRulesBundle } from "../src/rules-bundle.js";
import { defaultTechRoot } from "../src/tech-library.js";
import { rulesForGame } from "../src/turn-service.js";
import { createUniverseServer } from "../src/server.js";

const config = loadGameConfig();
const loaded = loadRulesBundle(defaultTechRoot());
if (!loaded.ok) throw new Error(loaded.problems.join("\n"));
const rules = loaded.bundle;

describe("game acceptance", () => {
  it("exports and re-imports a played game with state, orders, history, and views", async () => {
    await withServer(async (base, store) => {
      const created = await json(await fetch(`${base}/api/games`, post(gameBody())));
      await submit(base, created.id, 2400);
      await submit(base, created.id, 2401);
      const before = store.getState(created.id);
      assert.ok(before);
      const exported = await json(await fetch(`${base}/api/games/${created.id}/export`));
      assert.equal(exported.schema, "jason-stars.game");
      assert.equal(exported.play.year, 2402);
      assert.equal(exported.play.states.length, 3);
      assert.ok(exported.play.orders.length > 0);
      assert.ok(exported.play.views.length > 0);
      const imported = await json(await fetch(`${base}/api/games/import`, post(exported)));
      assert.notEqual(imported.id, created.id);
      const restored = store.getState(imported.id);
      assert.ok(restored);
      assert.equal(restored.year, 2402);
      assert.equal(stateHash(JSON.parse(restored.stateJson)), stateHash(JSON.parse(before.stateJson)));
      assert.equal(store.listAllOrders(imported.id).length, store.listAllOrders(created.id).length);
      assert.equal(store.listViews(imported.id).length, store.listViews(created.id).length);
      assert.equal(store.listStates(imported.id).length, 3);
      const view = await json(await fetch(`${base}/api/games/${imported.id}/view`));
      assert.equal(view.year, 2402);
      const history = await json(await fetch(`${base}/api/games/${imported.id}/view?year=2400`));
      assert.equal(history.year, 2400);
      const listed = await json(await fetch(`${base}/api/games`));
      const summary = listed.find((game: { id: string }) => game.id === imported.id);
      assert.equal(summary.year, 2402);
    });
  });

  it("resumes the same year and state hash after the server restarts", async () => {
    const dir = mkdtempSync(join(tmpdir(), "jason-stars-accept-"));
    const dbPath = join(dir, "game.sqlite");
    try {
      const first = await startServer(dbPath);
      const created = await json(await fetch(`${first.base}/api/games`, post(gameBody())));
      await submit(first.base, created.id, 2400);
      const before = first.store.getState(created.id);
      assert.ok(before);
      const year = before.year;
      const hash = stateHash(JSON.parse(before.stateJson));
      await first.close();

      const second = await startServer(dbPath);
      try {
        const resumed = second.store.getState(created.id);
        assert.ok(resumed);
        assert.equal(resumed.year, year);
        assert.equal(stateHash(JSON.parse(resumed.stateJson)), hash);
        const view = await json(await fetch(`${second.base}/api/games/${created.id}/view`));
        assert.equal(view.year, year);
        const listed = await json(await fetch(`${second.base}/api/games`));
        assert.equal(listed[0].year, year);
      } finally {
        await second.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("replays saved orders to the same state hashes", async () => {
    await withServer(async (base, store) => {
      const created = await json(await fetch(`${base}/api/games`, post(gameBody())));
      await submit(base, created.id, 2400);
      await submit(base, created.id, 2401);
      const game = store.getGame(created.id);
      assert.ok(game);
      const hashes = replaySavedOrders(store, created.id, rulesForGame(store, game, rules));
      assert.deepEqual(hashes.map((row) => row.year), [2400, 2401, 2402]);
      for (const row of hashes) {
        const stored = store.getState(created.id, row.year);
        assert.ok(stored);
        assert.equal(row.hash, stateHash(JSON.parse(stored.stateJson)));
      }
    });
  });

  it("finishes a seeded game once the minimum years have passed", async () => {
    await withServer(async (base) => {
      const created = await json(await fetch(`${base}/api/games`, post(gameBody())));
      await submit(base, created.id, 2400);
      const exported = await json(await fetch(`${base}/api/games/${created.id}/export`)) as {
        settings: { name: string };
        play: PlayExport;
      };
      exported.settings.name = "Seeded victory";
      seedLastTeamStanding(exported.play);
      const imported = await json(await fetch(`${base}/api/games/import`, post(exported)));
      const submitted = await json(await fetch(`${base}/api/games/${imported.id}/submit`, post({ year: 2450 })));
      assert.equal(submitted.status.status, "finished");
      assert.ok(submitted.status.year >= 2450);
      const view = await json(await fetch(`${base}/api/games/${imported.id}/view`));
      assert.equal(view.status ?? submitted.status.status, "finished");
    });
  });
});

function seedLastTeamStanding(play: PlayExport): void {
  const latest = play.states[play.states.length - 1]!;
  const state = latest.state as GameState;
  state.year = 2450;
  state.status = "active";
  state.winners = [];
  for (const player of state.players) {
    if (player.num !== 1) player.status = "dead";
  }
  latest.year = 2450;
  play.year = 2450;
  play.status = "active";
  play.views = play.views.filter((view) => view.year !== latest.year);
  play.orders = play.orders.filter((order) => order.year !== 2450);
}

async function submit(base: string, id: string, year: number): Promise<void> {
  const response = await fetch(`${base}/api/games/${id}/submit`, post({ year }));
  assert.equal(response.status, 200);
  const body = await json(response);
  assert.equal(body.generated, true);
}

async function withServer(
  run: (base: string, store: ReturnType<typeof createUniverseServer>["gameStore"]) => Promise<void>,
): Promise<void> {
  const started = await startServer();
  try {
    await run(started.base, started.store);
  } finally {
    await started.close();
  }
}

async function startServer(dbPath?: string): Promise<{
  base: string;
  store: ReturnType<typeof createUniverseServer>["gameStore"];
  close: () => Promise<void>;
}> {
  const started = createUniverseServer(dbPath ? { dbPath } : {});
  started.server.listen(0, "127.0.0.1");
  await once(started.server, "listening");
  const address = started.server.address() as AddressInfo;
  return {
    base: `http://127.0.0.1:${address.port}`,
    store: started.gameStore,
    close: async () => {
      started.server.closeAllConnections();
      started.server.close();
      await once(started.server, "close");
    },
  };
}

function gameBody() {
  return { settings: settings(), seats: seats() };
}

function settings(): GameSettings {
  return { ...defaultGameSettings(config), name: "Acceptance", seed: 7, maxPlayers: 2 };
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
