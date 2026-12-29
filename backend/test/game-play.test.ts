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

describe("game planet, research, and designs", () => {
  it("shows derived planet stats and saves queue, research, and designs on the draft", async () => {
    await withServer(async (base) => {
      const created = await json(await fetch(`${base}/api/games`, post(gameBody())));
      const view = await json(await fetch(`${base}/api/games/${created.id}/view?draft=1`));
      const planet = view.planets.find((item: { owned: boolean }) => item.owned);
      assert.ok(planet);
      assert.equal(typeof view.derived.habForMe[planet.id], "number");
      assert.equal(typeof view.derived.planets[planet.id].resources, "number");
      assert.equal(view.derived.nextConstructionUnlock, 10);
      assert.deepEqual(view.me.designSlots.ship, [view.designs.own.filter((design: { kind: string }) => design.kind === "ship").length, 12]);

      const queued = await json(await fetch(`${base}/api/games/${created.id}/orders/ops`, post({
        ops: [{ op: "setQueue", planetId: planet.id, items: [{ kind: "mines", quantity: 3 }] }],
      })));
      assert.deepEqual(queued.accepted, [0]);
      const drafted = await json(await fetch(`${base}/api/games/${created.id}/view?draft=1`));
      const draftedPlanet = drafted.planets.find((item: { id: string }) => item.id === planet.id);
      assert.equal(draftedPlanet.queue[0].kind, "mines");
      assert.equal(draftedPlanet.queue[0].quantity, 3);

      const estimate = await json(await fetch(`${base}/api/games/${created.id}/estimates/production`, post({ planetId: planet.id })));
      assert.equal(typeof estimate.years, "number");

      const research = await json(await fetch(`${base}/api/games/${created.id}/research`));
      assert.equal(research.schema, "researchState");
      const saved = await json(await fetch(`${base}/api/games/${created.id}/research`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          budgetPct: 40,
          allocation: research.fields.reduce((next: Record<string, number>, field: { field: string; allocation: number }) => {
            next[field.field] = field.allocation;
            return next;
          }, {}),
          locks: {},
        }),
      }));
      assert.equal(saved.budgetPct, 40);
      const afterResearch = await json(await fetch(`${base}/api/games/${created.id}/view?draft=1`));
      assert.equal(afterResearch.me.research.budgetPct, 40);

      const session = await json(await fetch(`${base}/api/games/${created.id}/designs/session`));
      assert.equal(session.shipCap, 12);
      assert.equal(session.nextConstructionUnlock, 10);
      const listed = await json(await fetch(`${base}/api/games/${created.id}/designs?kind=ship`));
      const source = listed.designs[0];
      assert.ok(source);
      const createdDesign = await json(await fetch(`${base}/api/games/${created.id}/designs`, post({
        ...source,
        id: "",
        name: "Draft scout",
      })));
      assert.equal(createdDesign.name, "Draft scout");
      const afterDesign = await json(await fetch(`${base}/api/games/${created.id}/view?draft=1`));
      assert.equal(afterDesign.designs.own.some((design: { name: string }) => design.name === "Draft scout"), true);
      assert.equal(afterDesign.me.designSlots.ship[0], view.me.designSlots.ship[0] + 1);

      const rejected = await json(await fetch(`${base}/api/games/${created.id}/orders/ops`, post({
        ops: [{ op: "setQueue", planetId: planet.id, items: [{ kind: "mines", quantity: 0 }] }],
      })));
      assert.equal(rejected.rejected.length, 1);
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
  return { ...defaultGameSettings(config), name: "Planet yard", seed: 7, maxPlayers: 2 };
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
