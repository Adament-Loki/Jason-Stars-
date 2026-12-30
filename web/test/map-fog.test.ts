import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  cloakAdjustedPenRange,
  cloakAdjustedRange,
  coveredBySensors,
  isCloakDetectPercent,
  nextPlanetClick,
  sensorReach,
  snapCloakDetectPercent,
  wrapDistance,
  wrapPathSegments,
} from "../src/map-fog.ts";
import { appendFleetWaypoint, DEFAULT_FLEET_WARP } from "../src/game/waypoints.ts";

describe("map fog and planet clicks", () => {
  it("uses the longer of normal and penetrating range", () => {
    assert.equal(sensorReach({ x: 0, y: 0, range: 50, penRange: 25 }), 50);
    assert.equal(sensorReach({ x: 0, y: 0, range: 0, penRange: 40 }), 40);
  });

  it("covers a point inside sensor reach and hides a point beyond it", () => {
    const sensors = [{ x: 100, y: 100, range: 50, penRange: 0 }];
    assert.equal(coveredBySensors(120, 100, sensors, 1000, 1000), true);
    assert.equal(coveredBySensors(400, 400, sensors, 1000, 1000), false);
  });

  it("measures wrap distance across the board edge", () => {
    assert.equal(wrapDistance(10, 10, 990, 10, 1000, 1000), 20);
    assert.equal(coveredBySensors(990, 10, [{ x: 10, y: 10, range: 30, penRange: 0 }], 1000, 1000), true);
  });

  it("splits a wrap-around route into two board segments", () => {
    const segments = wrapPathSegments({ x: 10, y: 10 }, { x: 990, y: 10 }, 1000, 1000, true, true);
    assert.equal(segments.length, 2);
    assert.deepEqual(segments[0], [{ x: 10, y: 10 }, { x: -10, y: 10 }]);
    assert.deepEqual(segments[1], [{ x: 1010, y: 10 }, { x: 990, y: 10 }]);
  });

  it("shrinks normal scanner range by the cloak detection percent", () => {
    assert.equal(cloakAdjustedRange(50, 0), 50);
    assert.equal(cloakAdjustedRange(50, 50), 25);
    assert.equal(cloakAdjustedRange(50, 90), 50 * (1 - 90 / 100));
    assert.equal(cloakAdjustedPenRange(30, 50), 30);
    assert.equal(isCloakDetectPercent(15), false);
    assert.equal(snapCloakDetectPercent(15), 20);
    assert.equal(snapCloakDetectPercent(14), 10);
  });

  it("cycles owned fleets after the planet and then returns to the planet", () => {
    assert.equal(nextPlanetClick("hw", null, ["f1", "f2"]), "hw");
    assert.equal(nextPlanetClick("hw", "hw", ["f1", "f2"]), "f1");
    assert.equal(nextPlanetClick("hw", "f1", ["f1", "f2"]), "f2");
    assert.equal(nextPlanetClick("hw", "f2", ["f1", "f2"]), "hw");
    assert.equal(nextPlanetClick("hw", "hw", []), "hw");
  });

  it("draws the short wrap path as two edge stubs", () => {
    const direct = wrapPathSegments({ x: 100, y: 100 }, { x: 180, y: 140 }, 1000, 1000, true, true);
    assert.deepEqual(direct, [[{ x: 100, y: 100 }, { x: 180, y: 140 }]]);
    const wrapped = wrapPathSegments({ x: 10, y: 10 }, { x: 990, y: 10 }, 1000, 1000, true, true);
    assert.deepEqual(wrapped, [
      [{ x: 10, y: 10 }, { x: -10, y: 10 }],
      [{ x: 1010, y: 10 }, { x: 990, y: 10 }],
    ]);
  });

  it("starts a fleet path at the current position when no waypoints exist", () => {
    const fleet = { waypoints: [], orbiting: "hw", x: 40, y: 50 };
    assert.equal(DEFAULT_FLEET_WARP, 6);
    assert.deepEqual(appendFleetWaypoint(fleet, { kind: "planet", id: "p2" }, DEFAULT_FLEET_WARP), [
      { target: { kind: "planet", id: "hw" }, warp: 0, task: { kind: "none" } },
      { target: { kind: "planet", id: "p2" }, warp: 6, task: { kind: "none" } },
    ]);
    const moving = {
      waypoints: [
        { target: { kind: "planet" as const, id: "hw" }, warp: 0, task: { kind: "none" as const } },
        { target: { kind: "planet" as const, id: "p2" }, warp: 6, task: { kind: "none" as const } },
      ],
      orbiting: "hw",
      x: 40,
      y: 50,
    };
    assert.equal(appendFleetWaypoint(moving, { kind: "space", x: 12, y: 18 }, 8).length, 3);
  });
});
