import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SizeName } from "@jason-stars/contracts";
import { createUniverse, edgeClusterPlanetIds, homeworldCap, homeworldSeparation } from "../src/index.js";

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

describe("map edge", () => {
  it("blocks the last cluster before the top or bottom and leaves the side seam open", () => {
    const clusters = [];
    for (const y of [100, 200, 300]) {
      for (const x of [100, 200, 300]) {
        clusters.push({ centerX: x, centerY: y, planetIds: [`${x},${y}`] });
      }
    }
    const blocked = edgeClusterPlanetIds(clusters, 1000);
    for (const id of ["100,200", "200,200", "300,200"]) {
      assert.equal(blocked.has(id), false, id);
    }
    for (const id of ["100,100", "200,100", "300,100", "100,300", "200,300", "300,300"]) {
      assert.equal(blocked.has(id), true, id);
    }
  });

  it("counts a neighbor across the side seam in the same vertical corridor", () => {
    const blocked = edgeClusterPlanetIds(
      [
        { centerX: 10, centerY: 100, planetIds: ["bottom-left"] },
        { centerX: 980, centerY: 40, planetIds: ["lower-right"] },
        { centerX: 10, centerY: 200, planetIds: ["upper-left"] },
      ],
      1000,
    );
    assert.equal(blocked.has("bottom-left"), false);
    assert.equal(blocked.has("lower-right"), true);
    assert.equal(blocked.has("upper-left"), true);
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
