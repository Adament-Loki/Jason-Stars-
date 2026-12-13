import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defaultEventsConfig } from "../src/events/config.js";
import { cometDue, cometTargetEligible, planetaryChangeDue, planetaryTargetEligible } from "../src/events/yearly.js";
import { eventPreset } from "../src/events/rates.js";

describe("comet and planetary change", () => {
  it("uses a 5 percent medium chance and skips the opening comet years", () => {
    const settings = eventPreset("default");
    assert.equal(cometDue({ year: 2409, startYear: 2400, rng: () => 0, settings, config: defaultEventsConfig }), false);
    assert.equal(cometDue({ year: 2410, startYear: 2400, rng: () => 0.049, settings, config: defaultEventsConfig }), true);
    assert.equal(cometDue({ year: 2410, startYear: 2400, rng: () => 0.05, settings, config: defaultEventsConfig }), false);
    assert.equal(planetaryChangeDue({ year: 2410, rng: () => 0.049, settings, config: defaultEventsConfig }), true);
    assert.equal(cometDue({ year: 2500, startYear: 2400, rng: () => 0, settings: eventPreset("allOff"), config: defaultEventsConfig }), false);
  });

  it("spares a young owned world and a crowded world", () => {
    const young = { owned: true, colonizedYear: 2400, colonists: 100 };
    assert.equal(cometTargetEligible(young, 2419, defaultEventsConfig), false);
    assert.equal(cometTargetEligible(young, 2420, defaultEventsConfig), true);
    assert.equal(planetaryTargetEligible(young, 2419, defaultEventsConfig), false);
    assert.equal(planetaryTargetEligible({ owned: false, colonizedYear: null, colonists: 5001 }, 2500, defaultEventsConfig), false);
    assert.equal(planetaryTargetEligible({ owned: false, colonizedYear: null, colonists: 5000 }, 2500, defaultEventsConfig), true);
  });
});
