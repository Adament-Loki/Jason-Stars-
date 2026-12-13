import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { WormholePair } from "@jason-stars/contracts";
import { defaultEventsConfig } from "../src/events/config.js";
import { eventPreset } from "../src/events/rates.js";
import { collapseWormholes, spawnWormholes, wormholeStreams } from "../src/events/wormholes.js";

const edge = 1000;

describe("wormholes", () => {
  it("never collapses a rock-solid pair and does collapse an extremely volatile one on a zero roll", () => {
    const solid = collapseWormholes({
      pairs: [pair("wormhole-1", "rockSolid")],
      rng: () => 0,
      config: defaultEventsConfig,
    });
    assert.deepEqual(solid.collapsed, []);
    assert.equal(solid.pairs[0]?.yearsAtPosition, 1);
    const gone = collapseWormholes({
      pairs: [pair("wormhole-2", "extremelyVolatile")],
      rng: () => 0,
      config: defaultEventsConfig,
    });
    assert.deepEqual(gone.collapsed, ["wormhole-2"]);
  });

  it("spawns nothing when the rate is off and stays under the cap", () => {
    const off = spawnWormholes({
      pairs: [],
      edge,
      planets: [],
      homeworlds: [],
      settings: eventPreset("allOff"),
      config: defaultEventsConfig,
      countRng: () => 0,
      placeRng: () => 0,
      nextId: 1,
    });
    assert.deepEqual(off.pairs, []);
    const high = {
      ...defaultEventsConfig,
      wormhole: {
        ...defaultEventsConfig.wormhole,
        spawnPerYearPerMly2: { off: 0, low: 3, medium: 3, high: 3 },
        maxPairsPerMly2: { off: 0, low: 1, medium: 1, high: 1 },
      },
    };
    const capped = spawnWormholes({
      pairs: [],
      edge,
      planets: [],
      homeworlds: [],
      settings: eventPreset("allHigh"),
      config: high,
      countRng: () => 0,
      placeRng: wormholeStreams("seed", 2410).place,
      nextId: 1,
    });
    assert.equal(capped.pairs.length, 1);
    assert.equal(capped.pairs[0]?.id, "wormhole-1");
  });

  it("repeats the same collapse and spawn for the same seed", () => {
    assert.deepEqual(yearly("alpha", 2412), yearly("alpha", 2412));
    const alpha = wormholeStreams("alpha", 2412);
    const beta = wormholeStreams("beta", 2412);
    assert.notEqual(alpha.collapse(), beta.collapse());
  });
});

function yearly(seed: string, year: number) {
  const streams = wormholeStreams(seed, year);
  const collapsed = collapseWormholes({
    pairs: [pair("wormhole-1", "average"), pair("wormhole-2", "volatile")],
    rng: streams.collapse,
    config: defaultEventsConfig,
  });
  return spawnWormholes({
    pairs: collapsed.pairs,
    edge,
    planets: [],
    homeworlds: [],
    settings: eventPreset("default"),
    config: defaultEventsConfig,
    countRng: streams.spawn,
    placeRng: streams.place,
    nextId: 3,
  });
}

function pair(id: string, stability: WormholePair["stability"]): WormholePair {
  return { id, a: { x: 10, y: 10 }, b: { x: 800, y: 800 }, stability, yearsAtPosition: 0 };
}
