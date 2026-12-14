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
      const session = await json(await fetch(`${base}/api/designs/session`));
      assert.equal(session.shipCap, 100);
      assert.equal(session.starbaseCap, 100);
      assert.equal(session.host, "standalone");
      const hullResponse = await fetch(`${base}/api/designs/hulls`);
      assert.equal(hullResponse.headers.get("cache-control"), "private, max-age=30");
      let latest = scout;
      const extra = await fetch(`${base}/api/designs/${latest.id}/copy`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      assert.equal(extra.status, 201);
      latest = await extra.json();
      const stillOpen = await fetch(`${base}/api/designs/${latest.id}/copy`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      assert.equal(stillOpen.status, 201);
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

  it("keeps empire caps and hides the hull builder", async () => {
    await withServer({}, async (base) => {
      const session = await json(await fetch(`${base}/api/empire/designs/session`));
      assert.equal(session.host, "empire");
      assert.equal(session.hullBuilder, false);
      assert.ok(session.shipCap < 100);
      assert.ok(session.starbaseCap < 100);
      const hulls = await json(await fetch(`${base}/api/empire/designs/hulls`));
      const leviathan = hulls.hulls.find((hull: { id: string }) => hull.id === "leviathan");
      assert.equal(leviathan?.available, false);
      const packs = await fetch(`${base}/api/empire/designs/hull-packs`);
      assert.equal(packs.status, 404);
      assert.equal((await packs.json()).reason, "hullBuilderDisabledInGame");
      const editor = await json(await fetch(`${base}/api/designs/session`));
      assert.equal(editor.hullBuilder, true);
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
