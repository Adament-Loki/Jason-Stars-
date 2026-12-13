import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defaultEventsConfig } from "../src/events/config.js";
import { eventPreset } from "../src/events/rates.js";
import { mysteryTraderSpawns } from "../src/events/trader.js";

describe("mystery trader spawn", () => {
  it("waits until an even year after the offset, then uses 1 in N", () => {
    let rolls = 0;
    const rng = () => { rolls += 1; return 0; };
    const base = { startYear: 2400, tradersAlive: 0, rng, settings: eventPreset("default"), config: defaultEventsConfig };
    assert.equal(mysteryTraderSpawns({ ...base, year: 2439 }), false);
    assert.equal(mysteryTraderSpawns({ ...base, year: 2441 }), false);
    assert.equal(rolls, 0);
    assert.equal(mysteryTraderSpawns({ ...base, year: 2440 }), true);
    assert.equal(rolls, 1);
  });

  it("spends a roll at the cap and spawns nothing when the rate is off", () => {
    let rolls = 0;
    const rng = () => { rolls += 1; return 0; };
    assert.equal(mysteryTraderSpawns({ year: 2440, startYear: 2400, tradersAlive: 5, rng, settings: eventPreset("default"), config: defaultEventsConfig }), false);
    assert.equal(rolls, 1);
    assert.equal(mysteryTraderSpawns({ year: 2440, startYear: 2400, tradersAlive: 0, rng: () => 0, settings: eventPreset("allOff"), config: defaultEventsConfig }), false);
  });
});
