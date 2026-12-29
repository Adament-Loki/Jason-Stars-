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
import { createUniverseServer } from "../src/server.js";

const config = loadGameConfig();

describe("game victory and resign", () => {
  it("marks a resigning seat resigned and finishes when the last team remains", async () => {
    await withServer(async (base) => {
      const created = await json(await fetch(`${base}/api/games`, post(gameBody())));
      const saved = await json(await fetch(`${base}/api/games/${created.id}/orders/ops`, post({
        ops: [{ op: "resign", confirm: true }],
      })));
      assert.deepEqual(saved.accepted, [0]);

      const submitted = await json(await fetch(`${base}/api/games/${created.id}/submit`, post({ year: 2400 })));
      assert.equal(submitted.generated, true);
      assert.equal(submitted.status.status, "finished");
      assert.equal(submitted.status.seats.find((seat: { num: number }) => seat.num === 1)?.status, "resigned");

      const view = await json(await fetch(`${base}/api/games/${created.id}/view?draft=1`));
      assert.equal(view.derived.gameStatus, "finished");
      assert.deepEqual(view.derived.winners, [2]);
      assert.equal(view.players.find((player: { num: number }) => player.num === 1)?.status, "resigned");

      const kept = await json(await fetch(`${base}/api/games/${created.id}/keep-playing`, { method: "POST" }));
      assert.equal(kept.status, "active");
      const again = await json(await fetch(`${base}/api/games/${created.id}/submit`, post({ year: kept.year })));
      assert.equal(again.generated, true);
      assert.equal(again.status.status, "active");
      assert.equal(again.status.year, kept.year + 1);
    });
  });
});

async function withServer(run: (base: string) => Promise<void>): Promise<void> {
  const started = createUniverseServer();
  started.server.listen(0, "127.0.0.1");
  await once(started.server, "listening");
  const address = started.server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${address.port}`);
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
  return { ...defaultGameSettings(config), name: "Victory yard", seed: 7, maxPlayers: 2 };
}

function seats(): Seat[] {
  return [seat(1, "human"), seat(2, "ai")];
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
