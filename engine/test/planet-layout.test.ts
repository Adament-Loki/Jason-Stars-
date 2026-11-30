import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MIN_PLANET_SEPARATION } from "../src/layout-rules.js";
import { CLUSTER_SHAPES, placeClusterPlanets, type ClusterShape } from "../src/planet-layout.js";

const SHAPES = CLUSTER_SHAPES satisfies readonly ClusterShape[];

describe("cluster shapes", () => {
  for (const shape of SHAPES) {
    for (const radius of [10, 15]) {
      for (let count = 1; count <= 6; count += 1) {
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

          if (count === 6) {
            const farthest = Math.max(...planets.map((planet) => Math.hypot(planet.x - 100, planet.y - 200)));
            assert.ok(farthest >= radius - 1e-6, `${shape} outline is ${farthest} ly out`);
          }
        });
      }
    }
  }

  it("a hexagon of six sits on the rim", () => {
    const planets = placeClusterPlanets(0, 0, 12, 6, "hex", 0);
    for (const planet of planets) {
      assert.ok(Math.abs(Math.hypot(planet.x, planet.y) - 12) < 1e-6);
    }
  });

  it("a flat hex reaches the rim and is shorter across", () => {
    const planets = placeClusterPlanets(0, 0, 12, 6, "flat", 0);
    const distances = planets.map((planet) => Math.hypot(planet.x, planet.y));
    const max = Math.max(...distances);
    const min = Math.min(...distances);
    assert.ok(Math.abs(max - 12) < 1e-6);
    assert.ok(max > min + 1, `flat hex distances ${min} to ${max}`);
  });

  it("an arc leaves one side of the disk open", () => {
    const planets = placeClusterPlanets(0, 0, 12, 6, "arc", 0);
    const angles = planets.map((planet) => Math.atan2(planet.y, planet.x)).sort((a, b) => a - b);
    let gap = 0;
    for (let index = 0; index < angles.length; index += 1) {
      const current = angles[index] ?? 0;
      const next = angles[(index + 1) % angles.length] ?? 0;
      const step = index === angles.length - 1 ? next + Math.PI * 2 - current : next - current;
      gap = Math.max(gap, step);
    }
    assert.ok(gap > Math.PI, `open side is ${gap} radians`);
  });
});
