import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MIN_PLANET_SEPARATION } from "../src/layout-rules.js";
import { placeClusterPlanets, type ClusterShape } from "../src/planet-layout.js";

const SHAPES = ["hex", "star"] as const satisfies readonly ClusterShape[];

describe("cluster shapes", () => {
  for (const shape of SHAPES) {
    for (const radius of [10, 15]) {
      for (let count = 1; count <= 8; count += 1) {
        it(`${shape} seats ${count} inside a ${radius} ly disk`, () => {
          const planets = placeClusterPlanets(100, 200, radius, count, shape, 0.4);
          assert.equal(planets.length, count);

          for (const planet of planets) {
            const distance = Math.hypot(planet.x - 100, planet.y - 200);
            assert.ok(distance <= radius + 1e-6, `${distance} ly from the center`);
          }

          for (let i = 0; i < planets.length; i += 1) {
            for (let j = i + 1; j < planets.length; j += 1) {
              const left = planets[i];
              const right = planets[j];
              if (!left || !right) continue;
              const distance = Math.hypot(left.x - right.x, left.y - right.y);
              assert.ok(distance >= MIN_PLANET_SEPARATION - 1e-6, `pair is ${distance} ly apart`);
            }
          }
        });
      }
    }
  }

  it("a full hexagon uses the rim and the center", () => {
    const planets = placeClusterPlanets(0, 0, 12, 7, "hex", 0);
    const distances = planets.map((planet) => Math.hypot(planet.x, planet.y)).sort((a, b) => a - b);
    assert.ok(Math.abs((distances[0] ?? -1) - 0) < 1e-9);
    for (const distance of distances.slice(1)) {
      assert.ok(Math.abs(distance - 12) < 1e-9, `rim seat at ${distance}`);
    }
  });

  it("a five-point star puts five planets on the rim", () => {
    const planets = placeClusterPlanets(0, 0, 12, 5, "star", 0);
    for (const planet of planets) {
      assert.ok(Math.abs(Math.hypot(planet.x, planet.y) - 12) < 1e-9);
    }
  });

  it("an eighth planet sits halfway out", () => {
    for (const shape of SHAPES) {
      const planets = placeClusterPlanets(0, 0, 12, 8, shape, 0);
      const halfway = planets.filter((planet) => Math.abs(Math.hypot(planet.x, planet.y) - 6) < 1e-9);
      assert.equal(halfway.length, shape === "hex" ? 1 : 2);
    }
  });
});
