import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defaultEventsConfig } from "../src/events/config.js";
import { rollArtifact } from "../src/events/artifacts.js";
import { eventPreset } from "../src/events/rates.js";

describe("artifacts", () => {
  it("banks the greater of 500 and a tenth of the next level, only on a first landing", () => {
    const settings = eventPreset("default");
    assert.equal(rollArtifact({ firstColonization: true, nextLevelCost: 1000, rng: () => 0, settings, config: defaultEventsConfig }), 500);
    assert.equal(rollArtifact({ firstColonization: true, nextLevelCost: 10000, rng: () => 0, settings, config: defaultEventsConfig }), 1000);
    assert.equal(rollArtifact({ firstColonization: true, nextLevelCost: 10000, rng: () => 0, settings: eventPreset("allOff"), config: defaultEventsConfig }), 0);
    let rolled = false;
    assert.equal(rollArtifact({ firstColonization: false, nextLevelCost: 10000, rng: () => { rolled = true; return 0; }, settings, config: defaultEventsConfig }), 0);
    assert.equal(rolled, false);
  });
});
