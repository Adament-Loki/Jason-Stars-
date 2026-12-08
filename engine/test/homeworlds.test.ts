import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SizeName } from "@jason-stars/contracts";
import { UniverseInputError, createUniverse, homeworldCap, homeworldSeparation } from "../src/index.js";

const CAPS: Record<SizeName, number> = {
  small: 10,
  medium: 16,
  large: 24,
  huge: 30,
};

describe("homeworld caps", () => {
  for (const size of Object.keys(CAPS) as SizeName[]) {
    it(`${size} seats ${CAPS[size]} players`, () => {
      assert.equal(homeworldCap(size), CAPS[size]);
    });
  }

  it("keeps 90% of a grid step across the map", () => {
    assert.ok(Math.abs(homeworldSeparation(1000, 10) - (1000 / (Math.sqrt(10) + 1)) * 0.9) < 1e-9);
    assert.ok(Math.abs(homeworldSeparation(1500, 16) - 270) < 1e-9);
  });
});

describe("homeworld placement", () => {
  it("picks the same worlds for the same seed", () => {
    const first = createUniverse({ size: "small", seed: 1 })
      .planets.filter((planet) => planet.homeworld)
      .map((planet) => planet.id);
    const second = createUniverse({ size: "small", seed: 1 })
      .planets.filter((planet) => planet.homeworld)
      .map((planet) => planet.id);
    assert.deepEqual(first, second);
    assert.equal(first.length, 10);
  });

  it("seats only the requested players and leaves planet positions alone", () => {
    const full = createUniverse({ size: "small", seed: 1 });
    const seated = createUniverse({ size: "small", seed: 1, players: 4 });
    assert.equal(seated.planets.filter((planet) => planet.homeworld).length, 4);
    assert.deepEqual(
      seated.planets.map((planet) => [planet.id, planet.x, planet.y, planet.name]),
      full.planets.map((planet) => [planet.id, planet.x, planet.y, planet.name]),
    );
    const fullIds = new Set(full.planets.filter((planet) => planet.homeworld).map((planet) => planet.id));
    for (const planet of seated.planets) {
      if (planet.homeworld) assert.equal(fullIds.has(planet.id), true);
    }
    assert.throws(
      () => createUniverse({ size: "small", seed: 1, players: 11 }),
      (error: unknown) => error instanceof UniverseInputError && error.reason === "playersInvalid",
    );
  });
});
