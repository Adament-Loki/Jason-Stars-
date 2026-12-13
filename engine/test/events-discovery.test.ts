import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defaultEventsConfig } from "../src/events/config.js";
import { discoverMineral, type MineralStock } from "../src/events/discovery.js";
import { eventPreset } from "../src/events/rates.js";

const stock = (): MineralStock => ({
  owned: true,
  surface: { ironium: 0, boranium: 0, germanium: 0 },
  concentration: { ironium: 100, boranium: 10, germanium: 10 },
});

describe("mineral discovery", () => {
  it("ignores an unowned world and the years before the offset", () => {
    let rolls = 0;
    const rng = () => { rolls += 1; return 0; };
    assert.equal(discoverMineral({ world: { ...stock(), owned: false }, year: 2500, startYear: 2400, rng, settings: eventPreset("allHigh"), config: defaultEventsConfig }), null);
    assert.equal(discoverMineral({ world: stock(), year: 2409, startYear: 2400, rng, settings: eventPreset("allHigh"), config: defaultEventsConfig }), null);
    assert.equal(rolls, 0);
  });

  it("adds surface on a capped mineral and nothing when the rate is off", () => {
    const rolls = [0, 0, 0, 0];
    const found = discoverMineral({
      world: stock(),
      year: 2410,
      startYear: 2400,
      rng: () => rolls.shift() ?? 1,
      settings: eventPreset("allHigh"),
      config: defaultEventsConfig,
    });
    assert.equal(found?.surface.ironium, 100);
    assert.equal(found?.concentration.ironium, 100);
    assert.equal(discoverMineral({ world: stock(), year: 2410, startYear: 2400, rng: () => 0, settings: eventPreset("allOff"), config: defaultEventsConfig }), null);
  });
});
