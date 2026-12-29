import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defaultRandomEvents, defaultVictory, parseGameConfig } from "@jason-stars/contracts";
import { readFileSync } from "node:fs";
import { eventsSummary, victorySummary } from "../src/launcher/review.ts";

const parsed = parseGameConfig(JSON.parse(readFileSync(new URL("../../tech-tree/scale42/game.config.json", import.meta.url), "utf8")));
if (!parsed.ok) throw new Error("config");

describe("game review", () => {
  it("summarises default events and victory from game.config.json", () => {
    assert.equal(eventsSummary(defaultRandomEvents()), "10 of 10 events on, 0 high");
    const lines = victorySummary(defaultVictory(parsed.value));
    assert.equal(lines[0], "Owns 60% of planets");
    assert.equal(lines.includes("Tech level 35 in 4 fields"), true);
    assert.equal(lines.includes("1 criteria required"), true);
    assert.equal(lines.includes("Minimum 50 years before a winner"), true);
  });
});
