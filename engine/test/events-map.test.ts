import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Hazard, WormholePair } from "@jason-stars/contracts";
import { hazardCopies, overlaysFromUniverse, wormholeSegments } from "../src/events/map.js";

describe("map overlays", () => {
  it("drops expiry and hides everything under fog", () => {
    const hazard: Hazard = {
      id: "hazard-1",
      kind: "asteroidField",
      x: 10,
      y: 20,
      radius: 30,
      createdYear: 2400,
      activeFromYear: 2400,
      expiresYear: 2500,
    };
    const pair: WormholePair = {
      id: "wormhole-1",
      a: { x: 20, y: 20 },
      b: { x: 980, y: 20 },
      stability: "stable",
      yearsAtPosition: 3,
    };
    const open = overlaysFromUniverse({ hazards: [hazard], wormholePairs: [pair] }, false);
    assert.equal("expiresYear" in open.hazards[0]!, false);
    assert.equal(open.hazards[0]?.radius, 30);
    assert.equal(open.wormholes[0]?.stability, "stable");
    assert.deepEqual(overlaysFromUniverse({ hazards: [hazard], wormholePairs: [pair] }, true), { hazards: [], wormholes: [] });
  });

  it("splits a wormhole that crosses the edge and copies a disc that does too", () => {
    const segments = wormholeSegments({ x: 20, y: 20 }, { x: 980, y: 20 }, 1000);
    assert.equal(segments[0]?.[1].x, -20);
    assert.equal(segments[1]?.[1].x, 1020);
    const copies = hazardCopies({ id: "hazard-2", kind: "ionicNebula", x: 10, y: 10, radius: 40 }, 1000);
    assert.equal(copies.length, 4);
  });
});
