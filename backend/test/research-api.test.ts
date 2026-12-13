import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { describe, it } from "node:test";
import { createUniverseServer } from "../src/server.js";

describe("research api", () => {
  it("serves the race's tech tree", async () => {
    await withServer(async (base) => {
      const tree = await json(await fetch(`${base}/api/research/tree?text=cinder`));
      const cinder = tree.parts.find((part: { id: string }) => part.id === "cinder-drive");
      assert.equal(cinder.state, "researched");
      const hidden = await json(await fetch(`${base}/api/research/tree?text=settler`));
      assert.equal(hidden.parts.some((part: { id: string }) => part.id === "settlers-delight"), false);
      const shown = await json(await fetch(`${base}/api/research/parts/settlers-delight`));
      assert.equal(shown.part.available, false);
      assert.match(shown.part.reason, /Requires PRT: HE/);
      assert.equal(cinder.image, "images/components/cinder-drive.png");
      const tile = await fetch(`${base}/images/components/cinder-drive.png`);
      assert.equal(tile.status, 200);
      assert.equal(tile.headers.get("content-type"), "image/png");
      const bytes = new Uint8Array(await tile.arrayBuffer());
      assert.equal(bytes[0], 0x89);
      assert.equal(bytes[1], 0x50);
      const retina = await fetch(`${base}/images/components/128/cinder-drive.png`);
      assert.equal(retina.status, 200);
      const blocked = await fetch(`${base}/images/components/../research.config.json`);
      assert.equal(blocked.status, 404);
    });
  });

  it("uses one empire-wide budget and rejects a bad split", async () => {
    await withServer(async (base) => {
      const state = await json(await fetch(`${base}/api/research/state`));
      assert.equal(state.pool, 150);
      assert.equal(state.budgetPct, 15);
      assert.equal(state.resourcesPerTurn, 1000);
      const allocation = Object.fromEntries(state.fields.map((field: { field: string; allocation: number }) => [field.field, field.allocation]));
      const over = await fetch(`${base}/api/research/allocation`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ budgetPct: 101, allocation }),
      });
      assert.equal(over.status, 400);
      assert.match((await over.json()).message, /budget/);
      allocation.energy += 1;
      const bad = await fetch(`${base}/api/research/allocation`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ budgetPct: 15, allocation }),
      });
      assert.equal(bad.status, 400);
      assert.match((await bad.json()).message, /total 100/);
    });
  });

  it("rejects a locked field and a generalized-research override", async () => {
    await withServer(async (base) => {
      const state = await json(await fetch(`${base}/api/research/state`));
      const allocation = Object.fromEntries(state.fields.map((field: { field: string; allocation: number }) => [field.field, field.allocation]));
      const locks = Object.fromEntries(state.fields.map((field: { field: string }) => [field.field, field.field === "energy"]));
      assert.equal((await put(base, { budgetPct: 15, allocation, locks })).status, 200);
      allocation.energy = 40;
      const locked = await put(base, { budgetPct: 15, allocation, locks });
      assert.equal(locked.status, 400);
      assert.match((await locked.json()).message, /Energy is locked/);

      const race = await fetch(`${base}/api/research/race`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          prt: "HE",
          name: "HE",
          lrts: ["GeneralizedResearch"],
          rates: [1, 1, 1, 1, 1, 1],
          tech: [0, 0, 0, 0, 0, 0],
        }),
      });
      assert.equal(race.status, 200);
      const gr = await json(race);
      assert.equal(gr.generalized, true);
      assert.equal(gr.fields[2].level, 0);
      const turned = await json(await fetch(`${base}/api/research/turn`, { method: "POST" }));
      const before = Object.fromEntries(turned.fields.map((field: { field: string; progress: number }) => [field.field, field.progress]));
      const moved = await json(await put(base, { budgetPct: 15, grPrimary: "weapons" }));
      assert.equal(moved.grPrimary, "weapons");
      for (const field of moved.fields) assert.equal(field.progress, before[field.field]);
      const override = await put(base, { budgetPct: 15, allocation, grPrimary: "energy" });
      assert.equal(override.status, 400);
      assert.match((await override.json()).message, /Generalized Research/);
    });
  });

  it("accepts eight research fields", async () => {
    await withServer(async (base) => {
      const race = await fetch(`${base}/api/research/race`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          prt: "WM",
          name: "WM",
          lrts: [],
          rates: [1, 1, 1, 1, 1, 1],
          tech: [4, 0, 1, 1, 1, 1],
          rates8: { Miniaturization: 0, "Planetary/Orbital": 2 },
          tech8: { Miniaturization: 4, "Planetary/Orbital": 6 },
        }),
      });
      assert.equal(race.status, 200);
      const view = await json(race);
      const mini = view.fields.find((field: { field: string }) => field.field === "miniaturization");
      const planetary = view.fields.find((field: { field: string }) => field.field === "planetary");
      const weapons = view.fields.find((field: { field: string }) => field.field === "weapons");
      assert.equal(mini.costRate, "cheap");
      assert.equal(mini.level, 4);
      assert.equal(planetary.costRate, "expensive");
      assert.equal(planetary.level, 6);
      assert.equal(weapons.level, 0);
    });
  });
});

async function withServer(run: (base: string) => Promise<void>): Promise<void> {
  const { server } = createUniverseServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    server.closeAllConnections();
    server.close();
    await once(server, "close");
  }
}

function put(base: string, body: unknown): Promise<Response> {
  return fetch(`${base}/api/research/allocation`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function json(response: Response): Promise<Record<string, any>> {
  return (await response.json()) as Record<string, any>;
}
