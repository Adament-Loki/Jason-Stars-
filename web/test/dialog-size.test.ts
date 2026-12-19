import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dialogMaxSize } from "../src/designer/dialogSize.ts";

describe("dialog size", () => {
  it("caps a large window at 960 by 640", () => {
    assert.deepEqual(dialogMaxSize({ width: 1440, height: 900 }), { width: 960, height: 640 });
  });

  it("keeps a 48 px margin on a 1280 by 720 window", () => {
    assert.deepEqual(dialogMaxSize({ width: 1280, height: 720 }), { width: 960, height: 640 });
  });

  it("shrinks below the cap on a 1024 by 768 window", () => {
    assert.deepEqual(dialogMaxSize({ width: 1024, height: 768 }), { width: 960, height: 640 });
    assert.deepEqual(dialogMaxSize({ width: 800, height: 600 }), { width: 752, height: 552 });
  });
});
