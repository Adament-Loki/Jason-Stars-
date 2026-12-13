import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { describe, it } from "node:test";
import { createUniverse, listUniverseSizes } from "@jason-stars/engine";
import { eventPreset } from "@jason-stars/engine/events/client";
import { createUniverseServer } from "../src/server.js";
import type { UniverseStore } from "../src/store.js";

describe("universe api", () => {
  it("starts with no committed universe", async () => {
    await withServer(async (base) => {
      const response = await fetch(`${base}/api/universe`);
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), {
        schema: "universeSnapshot",
        schemaVersion: 1,
        universe: null,
      });
    });
  });

  it("commits the engine universe and reads that same document back", async () => {
    await withServer(async (base) => {
      const expected = createUniverse({ size: "small", seed: 1 }).toDocument();
      const created = await post(base, { size: "small", seed: 1 });
      assert.equal(created.status, 200);
      const body = await created.json();
      assert.deepEqual(body, expected);
      assert.equal(Object.hasOwn(body, "clusters"), false);

      const current = await fetch(`${base}/api/universe`);
      assert.equal(current.status, 200);
      assert.equal(current.headers.get("cache-control"), "no-store");
      assert.deepEqual(await current.json(), {
        schema: "universeSnapshot",
        schemaVersion: 1,
        universe: expected,
      });
    });
  });

  it("replaces the committed universe only when generation succeeds", async () => {
    await withServer(async (base, store) => {
      const first = createUniverse({ size: "medium", seed: 4 }).toDocument();
      assert.equal((await post(base, { size: "medium", seed: 4 })).status, 200);

      const rejected = await post(base, { size: "medium", seed: -3 });
      assert.equal(rejected.status, 400);
      assert.equal((await rejected.json()).reason, "seedInvalid");
      assert.deepEqual(store.get(), first);
      assert.deepEqual((await (await fetch(`${base}/api/universe`)).json()).universe, first);

      const next = createUniverse({ size: "large", seed: 9 }).toDocument();
      assert.equal((await post(base, { size: "large", seed: 9 })).status, 200);
      assert.deepEqual(store.get(), next);
      assert.deepEqual((await (await fetch(`${base}/api/universe`)).json()).universe, next);
    });
  });

  it("rejects a malformed request without committing", async () => {
    await withServer(async (base, store) => {
      const extra = await fetch(`${base}/api/universe`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          schema: "universeRequest",
          schemaVersion: 1,
          size: "small",
          seed: 1,
          planets: [],
        }),
      });
      assert.equal(extra.status, 400);
      assert.equal((await extra.json()).reason, "bodyInvalid");

      const unknown = await post(base, { size: "tiny", seed: 1 });
      assert.equal(unknown.status, 400);
      assert.equal((await unknown.json()).reason, "sizeUnknown");

      const broken = await fetch(`${base}/api/universe`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{",
      });
      assert.equal(broken.status, 400);
      assert.equal((await broken.json()).reason, "bodyInvalid");
      assert.equal(store.get(), undefined);
    });
  });

  it("seats the requested players", async () => {
    await withServer(async (base) => {
      const response = await fetch(`${base}/api/universe`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          schema: "universeRequest",
          schemaVersion: 1,
          size: "small",
          seed: 1,
          players: 3,
        }),
      });
      assert.equal(response.status, 200);
      const document = (await response.json()) as { planets: { homeworld: boolean }[] };
      assert.equal(document.planets.filter((planet) => planet.homeworld).length, 3);

      const tooMany = await fetch(`${base}/api/universe`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          schema: "universeRequest",
          schemaVersion: 1,
          size: "small",
          seed: 1,
          players: 11,
        }),
      });
      assert.equal(tooMany.status, 400);
      assert.equal((await tooMany.json()).reason, "playersInvalid");
    });
  });

  it("places hazards when event rates are on and leaves an all-off request unchanged", async () => {
    await withServer(async (base) => {
      const plain = createUniverse({ size: "small", seed: 1, players: 3 }).toDocument();
      const events = eventPreset("allHigh");
      events.rates.asteroidField = "off";
      const response = await fetch(`${base}/api/universe`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          schema: "universeRequest",
          schemaVersion: 1,
          size: "small",
          seed: 1,
          players: 3,
          events,
        }),
      });
      assert.equal(response.status, 200);
      const body = (await response.json()) as { planets: unknown; hazards?: { kind: string }[]; wormholePairs?: unknown[] };
      assert.deepEqual(body.planets, plain.planets);
      assert.equal(body.hazards?.some((hazard) => hazard.kind === "asteroidField"), false);
      assert.ok((body.wormholePairs?.length ?? 0) > 0);
      const off = await fetch(`${base}/api/universe`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          schema: "universeRequest",
          schemaVersion: 1,
          size: "small",
          seed: 1,
          players: 3,
          events: eventPreset("allOff"),
        }),
      });
      assert.equal(off.status, 200);
      assert.deepEqual(await off.json(), plain);

      const bad = await fetch(`${base}/api/universe`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          schema: "universeRequest",
          schemaVersion: 1,
          size: "small",
          seed: 1,
          events: { schema: "randomEventSettings", schemaVersion: 1, rates: { asteroidField: "medium" } },
        }),
      });
      assert.equal(bad.status, 400);
      assert.equal((await bad.json()).reason, "bodyInvalid");
    });
  });

  it("lists the square map sizes", async () => {
    await withServer(async (base) => {
      const response = await fetch(`${base}/api/sizes`);
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), {
        schema: "universeCatalog",
        schemaVersion: 1,
        sizes: listUniverseSizes(),
      });
    });
  });
});

async function withServer(
  run: (base: string, store: UniverseStore) => Promise<void>,
): Promise<void> {
  const { server, store } = createUniverseServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${address.port}`, store);
  } finally {
    server.closeAllConnections();
    server.close();
    await once(server, "close");
  }
}

function post(base: string, input: { size: string; seed: number }): Promise<Response> {
  return fetch(`${base}/api/universe`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      schema: "universeRequest",
      schemaVersion: 1,
      size: input.size,
      seed: input.seed,
    }),
  });
}
