import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defaultRace } from "@jason-stars/engine/race";
import { arResourcePointChange, economyPointChange, pointChangeLabel } from "../src/race/economy-cost.ts";

describe("economy point change", () => {
  it("shows the existing factory step cost without changing the formula", () => {
    const race = defaultRace("JoAT");
    const change = economyPointChange(race, "fout");
    assert.equal(change.current, 0);
    assert.equal(change.increase, -40);
    assert.equal(change.decrease, 40);
    assert.equal(pointChangeLabel(change), "Now 0 · + costs 40 · − refunds 40");
  });

  it("shows Alternate Reality resource steps of 100", () => {
    const change = arResourcePointChange(10);
    assert.equal(change.current, 0);
    assert.equal(change.increase, 100);
    assert.equal(change.decrease, -100);
    assert.equal(arResourcePointChange(8).current, -300);
  });
});
