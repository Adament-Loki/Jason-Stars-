import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { loadGameConfig } from "../src/game-config.js";
import { createUniverseServer } from "../src/server.js";

describe("game config", () => {
  it("loads the scale42 game defaults", () => {
    const config = loadGameConfig();
    assert.equal(config.victoryDefaults.exceedScore, 11000);
    assert.equal(config.victoryRanges.attainTechLevel.max, 42);
    assert.equal(config.homeworldCaps.small, 10);
  });

  it("loads the config when the server starts", () => {
    const started = createUniverseServer();
    try {
      assert.equal(started.gameConfig.defaults.density, "normal");
    } finally {
      started.server.close();
    }
  });
});
