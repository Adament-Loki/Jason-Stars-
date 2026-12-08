import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { describe, it } from "node:test";
import { createUniverseServer } from "../src/server.js";

describe("design api", () => {
  it("keeps 16 ship designs and 10 starbase designs", async () => {
    await withServer({}, async (base, designs) => {
      const ships = await json(await fetch(`${base}/api/designs?kind=ship`));
      const bases = await json(await fetch(`${base}/api/designs?kind=starbase`));
      assert.ok(ships.designs.length > 0);
      assert.ok(bases.designs.length > 0);
      const scout = ships.designs.find((design: { id: string }) => design.id === "starter-scout");
      assert.ok(scout);
      const hulls = await json(await fetch(`${base}/api/designs/hulls`));
      assert.equal(hulls.hulls.length, 41);
      assert.equal(hulls.hulls.every((hull: { available: boolean }) => hull.available), true);
      const leviathan = hulls.hulls.find((hull: { id: string }) => hull.id === "leviathan");
      assert.equal(leviathan?.available, true);
      const opened = await json(await fetch(`${base}/api/designs/preview`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: "preview-leviathan",
          empireId: "demo",
          kind: "ship",
          name: "Leviathan",
          notes: "",
          hullId: "leviathan",
          imageIndex: 0,
          slots: [],
          version: 0,
          createdTurn: 0,
          libraryVersion: "",
          ownerKind: "own",
          obsolete: false,
        }),
      }));
      assert.equal(opened.messages.some((message: { code: string }) => message.code === "E1"), false);
      const parts = await json(await fetch(`${base}/api/designs/parts?hullId=scout&slotIndex=0`));
      assert.ok(parts.parts.some((part: { id: string }) => part.id === "cinder-drive"));
      assert.equal(parts.parts.some((part: { id: string }) => part.id === "laser"), false);
      let latest = scout;
      while (ships.designs.length < 16) {
        const copy = await fetch(`${base}/api/designs/${latest.id}/copy`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
        assert.equal(copy.status, 201);
        latest = await copy.json();
        ships.designs.push(latest);
      }
      const overflow = await fetch(`${base}/api/designs/${latest.id}/copy`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      assert.equal(overflow.status, 409);
      assert.match((await overflow.json()).message, /limit/);

      let baseDesign = bases.designs[0];
      while (bases.designs.length < 10) {
        const copy = await fetch(`${base}/api/designs/${baseDesign.id}/copy`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
        assert.equal(copy.status, 201, await copy.clone().text());
        baseDesign = await copy.json();
        bases.designs.push(baseDesign);
      }
      const eleventh = await fetch(`${base}/api/designs/${baseDesign.id}/copy`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      assert.equal(eleventh.status, 409);
    });
  });

  it("recomputes spec, locks edits, and asks before deleting ships", async () => {
    await withServer({}, async (base, store) => {
      const listed = await json(await fetch(`${base}/api/designs?kind=ship`));
      const scout = listed.designs.find((design: { id: string }) => design.id === "starter-scout");
      assert.ok(scout);
      const preview = await json(await fetch(`${base}/api/designs/preview`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...scout, spec: { cost: { resources: 1 } } }),
      }));
      assert.equal(preview.spec.mass, scout.spec.mass);
      assert.notEqual(preview.spec.cost.resources, 1);

      store.setCensus(scout.id, { existing: 2, built: 2 });
      const locked = await fetch(`${base}/api/designs/${scout.id}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...scout, name: "Renamed" }),
      });
      assert.equal(locked.status, 409);
      const copy = await fetch(`${base}/api/designs/${scout.id}/copy`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Scout spare" }),
      });
      assert.equal(copy.status, 201);
      const removed = await fetch(`${base}/api/designs/${scout.id}`, { method: "DELETE" });
      assert.equal(removed.status, 409);
      const confirmed = await fetch(`${base}/api/designs/${scout.id}?confirm=destroy`, { method: "DELETE" });
      assert.equal(confirmed.status, 200);
    });
  });

  it("hides the sandbox until the flag is on", async () => {
    await withServer({}, async (base) => {
      const off = await fetch(`${base}/api/sandbox/sets`);
      assert.equal(off.status, 404);
    });
    await withServer({ sandboxEnv: { FEATURE_BALANCE_SANDBOX: "true" } }, async (base) => {
      const on = await fetch(`${base}/api/sandbox/sets`);
      assert.equal(on.status, 200);
      assert.deepEqual(await on.json(), { sets: [] });
    });
  });
});

async function withServer(
  options: { sandboxEnv?: NodeJS.ProcessEnv },
  run: (base: string, designs: ReturnType<typeof createUniverseServer>["designs"]) => Promise<void>,
): Promise<void> {
  const started = createUniverseServer(options);
  started.server.listen(0, "127.0.0.1");
  await once(started.server, "listening");
  const address = started.server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${address.port}`, started.designs);
  } finally {
    started.server.closeAllConnections();
    started.server.close();
    await once(started.server, "close");
  }
}

async function json(response: Response): Promise<Record<string, any>> {
  return (await response.json()) as Record<string, any>;
}
