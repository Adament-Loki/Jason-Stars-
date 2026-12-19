import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { placeTooltip } from "../src/designer/tooltipPlace.ts";

describe("tooltip placement", () => {
  it("opens to the right when there is room", () => {
    const placed = placeTooltip(
      { left: 20, top: 40, right: 120, bottom: 66 },
      { width: 180, height: 80 },
      { width: 1280, height: 720 },
    );
    assert.deepEqual(placed, { left: 128, top: 40 });
  });

  it("flips left and up so the tooltip stays inside the window", () => {
    const placed = placeTooltip(
      { left: 1100, top: 680, right: 1260, bottom: 706 },
      { width: 220, height: 120 },
      { width: 1280, height: 720 },
    );
    assert.equal(placed.left + 220 <= 1276, true);
    assert.equal(placed.top + 120 <= 716, true);
    assert.equal(placed.left >= 4, true);
    assert.equal(placed.top >= 4, true);
  });
});
