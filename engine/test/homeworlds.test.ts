import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SizeName } from "@jason-stars/contracts";
import { createUniverse, homeworldCap, homeworldSeparation } from "../src/index.js";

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
});
