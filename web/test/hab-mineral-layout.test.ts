import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  attributePercent,
  concentrationPercent,
  habAxisLayout,
  mineralBarPercent,
  nextMineralScale,
} from "../src/game/hab-mineral-layout.ts";

describe("hab and mineral layout", () => {
  it("places environment edges and the centre on the −200..200 scale", () => {
    assert.equal(attributePercent(-200), 0);
    assert.equal(attributePercent(0), 50);
    assert.equal(attributePercent(200), 100);
    assert.equal(attributePercent(-300), 0);
    assert.equal(attributePercent(300), 100);
  });

  it("draws the race band and marks values outside it", () => {
    const inside = habAxisLayout(100, 40, 160, false);
    assert.equal(inside.bandLeftPct, attributePercent(40));
    assert.equal(inside.bandWidthPct, attributePercent(160) - attributePercent(40));
    assert.equal(inside.markerPct, attributePercent(100));
    assert.equal(inside.outside, false);

    const lowEdge = habAxisLayout(40, 40, 160, false);
    assert.equal(lowEdge.outside, false);
    const highEdge = habAxisLayout(160, 40, 160, false);
    assert.equal(highEdge.outside, false);

    const outside = habAxisLayout(6, 40, 160, false);
    assert.equal(outside.outside, true);
    assert.equal(outside.markerPct, attributePercent(6));
  });

  it("treats an immune axis as a full green band", () => {
    const layout = habAxisLayout(-180, 40, 160, true);
    assert.equal(layout.immune, true);
    assert.equal(layout.outside, false);
    assert.equal(layout.bandLeftPct, 0);
    assert.equal(layout.bandWidthPct, 100);
    assert.equal(layout.markerPct, attributePercent(-180));
  });

  it("places concentration diamonds at 5 and 100 and scales surface bars", () => {
    assert.equal(concentrationPercent(5), 0);
    assert.equal(concentrationPercent(100), 100);
    assert.equal(mineralBarPercent(0, 1500), 0);
    assert.equal(mineralBarPercent(1500, 1500), 100);
    assert.equal(mineralBarPercent(3000, 1500), 100);
    assert.equal(mineralBarPercent(750, 1500), 50);
  });

  it("cycles the mineral scale through 500, 1500, and 5000 kT", () => {
    assert.equal(nextMineralScale(1500), 5000);
    assert.equal(nextMineralScale(5000), 500);
    assert.equal(nextMineralScale(500), 1500);
  });
});
