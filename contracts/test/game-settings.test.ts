import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  defaultGameSettings,
  parseGameConfig,
  validateGameSettings,
  type GameConfig,
  type GameSettings,
} from "../src/index.js";

const config = loadConfig();

describe("game settings", () => {
  it("loads game.config.json and accepts the defaults", () => {
    const settings = defaultGameSettings(config);
    assert.deepEqual(validateGameSettings(settings, config), []);
    assert.equal(settings.victory.enabled.ownPlanetsPct, 60);
    assert.equal(settings.victory.enabled.attainTech?.level, 35);
    assert.equal(settings.victory.criteriaRequired, 1);
    assert.equal(settings.victory.minYears, 50);
    assert.equal(settings.victory.lastPlayerStanding, true);
    assert.equal(config.densityFactors.normal, 1);
    assert.equal(config.positionFactors.moderate, 1);
  });

  it("rejects each invalid settings field", () => {
    const base = defaultGameSettings(config);
    assert.equal(paths({ ...base, name: "" }).includes("name"), true);
    assert.equal(paths({ ...base, name: "x".repeat(41) }).includes("name"), true);
    assert.equal(paths({ ...base, size: "tiny" as GameSettings["size"] }).includes("size"), true);
    assert.equal(paths({ ...base, density: "wide" as GameSettings["density"] }).includes("density"), true);
    assert.equal(paths({ ...base, playerPositions: "near" as GameSettings["playerPositions"] }).includes("playerPositions"), true);
    assert.equal(paths({ ...base, seed: -1 }).includes("seed"), true);
    assert.equal(paths({ ...base, maxPlayers: 11 }).includes("maxPlayers"), true);
    assert.equal(paths({ ...base, mode: "hosted" as GameSettings["mode"] }).includes("mode"), true);
    assert.equal(paths({ ...base, teamsWinTogether: false as unknown as true }).includes("teamsWinTogether"), true);
    assert.equal(paths({
      ...base,
      victory: { ...base.victory, enabled: {}, criteriaRequired: 1 },
    }).includes("victory.enabled"), true);
    assert.equal(paths({
      ...base,
      victory: { ...base.victory, criteriaRequired: 0 },
    }).includes("victory.criteriaRequired"), true);
    assert.equal(paths({
      ...base,
      victory: { ...base.victory, minYears: 40 },
    }).includes("victory.minYears"), true);
    assert.equal(paths({
      ...base,
      victory: {
        ...base.victory,
        enabled: { ...base.victory.enabled, attainTech: { level: 12, fields: 4 } },
      },
    }).includes("victory.enabled.attainTech.level"), true);
  });
});

function paths(settings: GameSettings): string[] {
  return validateGameSettings(settings, config).map((problem) => problem.path);
}

function loadConfig(): GameConfig {
  const parsed = parseGameConfig(JSON.parse(readFileSync(new URL("../../tech-tree/scale42/game.config.json", import.meta.url), "utf8")));
  assert.equal(parsed.ok, true);
  if (!parsed.ok) throw new Error("config");
  return parsed.value;
}
