import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SEED_MAX, parseUniverseRequest } from "../src/index.js";

describe("parseUniverseRequest", () => {
  it("accepts a size and an integer seed", () => {
    const parsed = parseUniverseRequest({
      schema: "universeRequest",
      schemaVersion: 1,
      size: "small",
      seed: 1,
    });
    assert.deepEqual(parsed, {
      ok: true,
      value: {
        schema: "universeRequest",
        schemaVersion: 1,
        size: "small",
        seed: 1,
      },
    });
  });

  it("accepts the inclusive seed bounds", () => {
    assert.equal(parseUniverseRequest(request(0)).ok, true);
    assert.equal(parseUniverseRequest(request(SEED_MAX)).ok, true);
  });

  it("rejects an extra property", () => {
    const parsed = parseUniverseRequest({ ...request(1), owner: "A" });
    assert.deepEqual(parsed, { ok: false, reason: "bodyInvalid" });
  });

  it("rejects the wrong schema", () => {
    const parsed = parseUniverseRequest({ ...request(1), schema: "turnPlan" });
    assert.deepEqual(parsed, { ok: false, reason: "bodyInvalid" });
  });

  it("rejects an unknown size", () => {
    const parsed = parseUniverseRequest({ ...request(1), size: "tiny" });
    assert.deepEqual(parsed, { ok: false, reason: "sizeUnknown" });
  });

  it("accepts a player count and rejects one outside 1 through 30", () => {
    const seated = parseUniverseRequest({ ...request(1), players: 4 });
    assert.equal(seated.ok, true);
    if (seated.ok) assert.equal(seated.value.players, 4);
    for (const players of [0, 31, 1.5, "4"]) {
      const parsed = parseUniverseRequest({ ...request(1), players });
      assert.deepEqual(parsed, { ok: false, reason: "playersInvalid" });
    }
  });

  it("accepts density and player positions and rejects unknown names", () => {
    const parsed = parseUniverseRequest({ ...request(1), density: "packed", playerPositions: "distant" });
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.value.density, "packed");
      assert.equal(parsed.value.playerPositions, "distant");
    }
    assert.deepEqual(parseUniverseRequest({ ...request(1), density: "wide" }), { ok: false, reason: "bodyInvalid" });
    assert.deepEqual(parseUniverseRequest({ ...request(1), playerPositions: "near" }), { ok: false, reason: "bodyInvalid" });
  });

  it("rejects a seed that is not a uint32", () => {
    for (const seed of [-1, 1.5, SEED_MAX + 1, Number.NaN, "1"]) {
      const parsed = parseUniverseRequest({ ...request(1), seed });
      assert.deepEqual(parsed, { ok: false, reason: "seedInvalid" });
    }
  });
});

function request(seed: number) {
  return {
    schema: "universeRequest",
    schemaVersion: 1,
    size: "medium",
    seed,
  };
}
