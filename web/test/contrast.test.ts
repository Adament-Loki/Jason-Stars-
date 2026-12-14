import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { contrastRatio } from "../src/designer/contrast.ts";
import { SLOT_TYPES, slotPaint } from "../src/designer/slotStyle.ts";

describe("slot paint", () => {
  it("keeps markers unique and contrast at least 4.5 to 1", () => {
    const markers = SLOT_TYPES.map((type) => slotPaint(type, "classic").marker);
    assert.equal(new Set(markers).size, markers.length);
    assert.deepEqual(markers, [
      "Eng", "Mnv", "Wpn", "Shd", "Arm", "Scn", "Elc", "Mch", "Orb", "Gen", "Bom", "Min", "Lay",
      "S/A", "W/S", "E/M", "ShEM", "ScEM", "SAM", "LEM", "Crg", "Dok",
    ]);
    for (const theme of ["classic", "dark"] as const) {
      for (const type of SLOT_TYPES) {
        const paint = slotPaint(type, theme);
        assert.ok(contrastRatio(paint.ink, paint.fill) >= 4.5, `${theme} ${type} ${paint.ink} on ${paint.fill}`);
      }
    }
  });
});
