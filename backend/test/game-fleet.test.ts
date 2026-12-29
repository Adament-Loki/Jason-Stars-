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

describe("game fleet, diplomacy, and history", () => {
  it("saves waypoints on the draft, estimates the route, and keeps yearly views", async () => {
    await withServer(async (base) => {
      const created = await json(await fetch(`${base}/api/games`, post(gameBody())));
      const view = await json(await fetch(`${base}/api/games/${created.id}/view?draft=1`));
      const fleet = view.fleets.find((item: { owned: boolean; name: string }) => item.owned && item.name === "Scout");
      const dest = view.planets.find((item: { id: string }) => item.id !== fleet.orbiting);
      assert.ok(fleet && dest);
      assert.deepEqual(view.derived.lockedRelations, []);

      const empty = await json(await fetch(`${base}/api/games/${created.id}/estimates/route`, post({ fleetId: fleet.id })));
      assert.equal(empty.legs.length, 0);

      const saved = await json(await fetch(`${base}/api/games/${created.id}/orders/ops`, post({
        ops: [{
          op: "setWaypoints",
          fleetId: fleet.id,
          waypoints: [
            { target: { kind: "planet", id: fleet.orbiting }, warp: 0, task: { kind: "none" } },
            { target: { kind: "planet", id: dest.id }, warp: 6, task: { kind: "none" } },
          ],
        }],
      })));
      assert.deepEqual(saved.accepted, [0]);

      const drafted = await json(await fetch(`${base}/api/games/${created.id}/view?draft=1`));
      const draftedFleet = drafted.fleets.find((item: { id: string }) => item.id === fleet.id);
      assert.equal(draftedFleet.waypoints.length, 2);
      assert.equal(draftedFleet.waypoints[1].target.id, dest.id);

      const route = await json(await fetch(`${base}/api/games/${created.id}/estimates/route`, post({ fleetId: fleet.id })));
      assert.ok(route.legs.length >= 1);
      assert.equal(typeof route.legs[0].expectedHits, "number");
      assert.equal(typeof route.legs[0].expectedDamage, "number");
      assert.ok(route.legs[0].shortcut === null || typeof route.legs[0].shortcut.id === "string");

      const related = await json(await fetch(`${base}/api/games/${created.id}/orders/ops`, post({
        ops: [{ op: "setRelation", playerNum: 2, relation: "friend" }],
      })));
      assert.deepEqual(related.accepted, [0]);
      const afterRelation = await json(await fetch(`${base}/api/games/${created.id}/view?draft=1`));
      assert.equal(afterRelation.me.relations["2"], "friend");

      const scores = await json(await fetch(`${base}/api/games/${created.id}/scores`));
      assert.equal(scores.length, 2);
      assert.equal(typeof scores[0].score, "number");

      const submitted = await json(await fetch(`${base}/api/games/${created.id}/submit`, post({ year: 2400 })));
      assert.equal(submitted.status.year, 2401);
      const moved = await json(await fetch(`${base}/api/games/${created.id}/view?draft=1`));
      const movedFleet = moved.fleets.find((item: { id: string }) => item.id === fleet.id);
      assert.ok(movedFleet.x !== fleet.x || movedFleet.y !== fleet.y || movedFleet.orbiting !== fleet.orbiting);

      const history = await json(await fetch(`${base}/api/games/${created.id}/view?year=2400`));
      assert.equal(history.year, 2400);
      const historyFleet = history.fleets.find((item: { id: string }) => item.id === fleet.id);
      assert.equal(historyFleet.x, fleet.x);
      assert.equal(historyFleet.y, fleet.y);
    });
  });

  it("locks a team relation and still allows an alliance change", async () => {
    await withServer(async (base) => {
      const created = await json(await fetch(`${base}/api/games`, post({
        settings: { ...settings(), name: "Team yard", maxPlayers: 3 },
        seats: [
          { ...seat(1, "human"), team: "A", alliance: "1" },
          { ...seat(2, "ai"), team: "A" },
          { ...seat(3, "ai"), alliance: "1" },
        ],
      })));
      const view = await json(await fetch(`${base}/api/games/${created.id}/view?draft=1`));
      assert.deepEqual(view.derived.lockedRelations, [2]);

      const locked = await json(await fetch(`${base}/api/games/${created.id}/orders/ops`, post({
        ops: [{ op: "setRelation", playerNum: 2, relation: "enemy" }],
      })));
      assert.equal(locked.rejected.length, 1);

      const alliance = await json(await fetch(`${base}/api/games/${created.id}/orders/ops`, post({
        ops: [{ op: "setRelation", playerNum: 3, relation: "enemy" }],
      })));
      assert.deepEqual(alliance.accepted, [0]);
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
  return { ...defaultGameSettings(config), name: "Fleet yard", seed: 7, maxPlayers: 2 };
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
