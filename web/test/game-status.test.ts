import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { gameStatusLabel } from "../src/launcher/game-status.ts";

describe("game status label", () => {
  it("names setup, active, and finished games", () => {
    assert.equal(gameStatusLabel("setup"), "Setup");
    assert.equal(gameStatusLabel("active"), "In progress");
    assert.equal(gameStatusLabel("finished"), "Finished");
  });
});
