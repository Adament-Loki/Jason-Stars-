import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { boardDistance, wrapCoordinate, wrapDelta } from "../src/board.js";

describe("horizontal wrap", () => {
  it("folds coordinates onto one loop", () => {
    assert.equal(wrapCoordinate(0, 1000), 0);
    assert.equal(wrapCoordinate(1000, 1000), 0);
    assert.equal(wrapCoordinate(-15, 1000), 985);
    assert.equal(wrapCoordinate(1015, 1000), 15);
  });

  it("takes the shorter gap around the board", () => {
    assert.equal(wrapDelta(20, 1000), 20);
    assert.equal(wrapDelta(-20, 1000), -20);
    assert.equal(wrapDelta(980, 1000), -20);
    assert.equal(boardDistance(10, 40, 990, 40, 1000, 1000), 20);
    assert.equal(boardDistance(10, 10, 10, 990, 1000, 1000), 20);
    assert.equal(boardDistance(10, 10, 990, 990, 1000, 1000), Math.hypot(20, 20));
  });
});
