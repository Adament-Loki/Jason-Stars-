import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { alignMove, cellToLayer, clampZoom, pointerToCell, resizeBox, snapCell } from "../src/designer/builderCanvas.ts";

describe("builder canvas coordinates", () => {
  it("snaps to a quarter cell", () => {
    assert.equal(snapCell(1.12), 1);
    assert.equal(snapCell(1.13), 1.25);
    assert.equal(snapCell(-0.4), -0.5);
  });

  it("converts pointer positions through zoom and pan", () => {
    const canvas = { left: 100, top: 50 };
    assert.deepEqual(pointerToCell(100 + 4 * 32, 50 + 4 * 32, canvas, { x: 0, y: 0 }, 1), { x: 0, y: 0 });
    assert.deepEqual(pointerToCell(100 + 40 + 4 * 32 * 0.5, 50 + 20 + 4 * 32 * 0.5, canvas, { x: 40, y: 20 }, 0.5), { x: 0, y: 0 });
    assert.deepEqual(pointerToCell(100 - 16 + (1 + 4) * 32 * 2, 50 + 8 + (2 + 4) * 32 * 2, canvas, { x: -16, y: 8 }, 2), { x: 1, y: 2 });
    assert.deepEqual(pointerToCell(100 + 10 + (0.5 + 4) * 32 * 1.5, 50 - 6 + (1.25 + 4) * 32 * 1.5, canvas, { x: 10, y: -6 }, 1.5), { x: 0.5, y: 1.25 });
  });

  it("maps a cell back to the untransformed layer", () => {
    assert.deepEqual(cellToLayer(0, 0), { x: 128, y: 128 });
    assert.deepEqual(cellToLayer(1.25, -0.5), { x: 168, y: 112 });
  });

  it("clamps zoom and keeps a resized box at least half a cell", () => {
    assert.equal(clampZoom(1.5), 1.5);
    assert.equal(clampZoom(0.1), 0.5);
    assert.equal(clampZoom(3), 2);
    assert.deepEqual(resizeBox({ x: 1, y: 2, w: 2, h: 1 }, 0.2, 1.4), { x: 1, y: 2, w: 0.5, h: 1.5 });
  });

  it("snaps a move onto a neighbour guide", () => {
    const aligned = alignMove({ x: 1.1, y: 2.05 }, [{ x: 1, y: 4 }]);
    assert.deepEqual(aligned.point, { x: 1, y: 2 });
    assert.equal(aligned.guideX, 1);
    assert.equal(aligned.guideY, null);
  });
});
