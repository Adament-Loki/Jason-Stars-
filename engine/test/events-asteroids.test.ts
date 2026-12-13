import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Hazard } from "@jason-stars/contracts";
import { defaultEventsConfig } from "../src/events/config.js";
import { eventStream } from "../src/events/streams.js";
import {
  detectHazards,
  hazardContains,
  isActive,
  resolveAsteroidHits,
  segmentLengthInside,
  spawnHazards,
} from "../src/events/hazards.js";
import { eventPreset } from "../src/events/rates.js";
import { hazardDamageMessage, hazardDetectedMessage, hazardEnteredMessage, hazardGoneMessage } from "../src/events/messages.js";

const edge = 1000;

describe("asteroid field geometry", () => {
  const disc = hazard("hazard-1", 100, 100, 50);

  it("measures a chord through the centre, a tangent, a miss, and a segment that ends inside", () => {
    assert.ok(Math.abs(segmentLengthInside({ x: 100, y: 50 }, { x: 100, y: 150 }, disc, edge) - 100) < 1e-6);
    assert.equal(segmentLengthInside({ x: 40, y: 150 }, { x: 160, y: 150 }, disc, edge), 0);
    assert.equal(segmentLengthInside({ x: 0, y: 0 }, { x: 10, y: 10 }, disc, edge), 0);
    const partial = segmentLengthInside({ x: 100, y: 100 }, { x: 100, y: 200 }, disc, edge);
    assert.ok(Math.abs(partial - 50) < 1e-6);
  });

  it("follows a segment and a disc across the map edge", () => {
    const wrapped = segmentLengthInside({ x: 990, y: 100 }, { x: 10, y: 100 }, disc, edge);
    assert.equal(wrapped, 0);
    const edgeDisc = hazard("hazard-2", 0, 100, 30);
    const across = segmentLengthInside({ x: 980, y: 100 }, { x: 20, y: 100 }, edgeDisc, edge);
    assert.ok(Math.abs(across - 40) < 1e-6);
    assert.equal(hazardContains(edgeDisc, { x: 990, y: 100 }, edge), true);
  });
});

describe("asteroid hits", () => {
  const rules = defaultEventsConfig.minefield.standard;
  const field = hazard("hazard-1", 100, 100, 50);

  it("deals 0.8 of the placeholder damage above safe warp and nothing at or below it", () => {
    const crossed = resolveAsteroidHits({
      from: { x: 100, y: 50 },
      to: { x: 100, y: 150 },
      warp: 5,
      edge,
      year: 2400,
      hazards: [field],
      rng: () => 0,
      ...rules,
      damageFactor: 0.8,
      hitChanceFactor: 1,
    });
    assert.equal(crossed.length, 1);
    assert.equal(crossed[0]?.hits, 100);
    assert.equal(crossed[0]?.damage, 100 * rules.perHitDamage * 0.8);
    const safe = resolveAsteroidHits({
      from: { x: 100, y: 50 },
      to: { x: 100, y: 150 },
      warp: rules.safeWarp,
      edge,
      year: 2400,
      hazards: [field],
      rng: () => 0,
      ...rules,
      damageFactor: 0.8,
      hitChanceFactor: 1,
    });
    assert.deepEqual(safe, []);
    const still = resolveAsteroidHits({
      from: { x: 100, y: 100 },
      to: { x: 100, y: 100 },
      warp: 8,
      edge,
      year: 2400,
      hazards: [field],
      rng: () => 0,
      ...rules,
      damageFactor: 0.8,
      hitChanceFactor: 1,
    });
    assert.deepEqual(still, []);
  });

  it("stays near the expected hit rate over 10000 seeded crossings", () => {
    const chance = rules.perLyChance;
    const ly = 20;
    let hits = 0;
    const trials = 10000;
    for (let trial = 0; trial < trials; trial += 1) {
      const rng = eventStream(`trial:${trial}`);
      const result = resolveAsteroidHits({
        from: { x: 100, y: 100 - ly / 2 },
        to: { x: 100, y: 100 + ly / 2 },
        warp: 6,
        edge,
        year: 2400,
        hazards: [field],
        rng,
        ...rules,
        damageFactor: 0.8,
        hitChanceFactor: 1,
      });
      hits += result[0]?.hits ?? 0;
    }
    const expected = trials * ly * chance;
    const sigma = Math.sqrt(trials * ly * chance * (1 - chance));
    assert.ok(Math.abs(hits - expected) <= 3 * sigma, `${hits} vs ${expected}`);
  });
});

describe("hazard lifetime and detection", () => {
  it("spawns inactive until next year and removes an expired hazard", () => {
    const config = {
      ...defaultEventsConfig,
      hazards: {
        ...defaultEventsConfig.hazards,
        asteroidField: {
          ...defaultEventsConfig.hazards.asteroidField,
          spawnPerYearPerMly2: { off: 0, low: 5, medium: 5, high: 5 },
          maxActivePerMly2: { off: 0, low: 5, medium: 5, high: 5 },
        },
      },
    };
    const spawned = spawnHazards({
      gameSeed: "game",
      year: 2410,
      edge,
      hazards: [hazard("hazard-1", 10, 10, 20, 2400, 2410)],
      nextHazardId: 2,
      settings: eventPreset("allHigh"),
      homeworlds: [],
      config,
    });
    assert.equal(spawned.hazards.some((item) => item.id === "hazard-1"), false);
    assert.ok(spawned.hazards.length > 0);
    assert.equal(spawned.hazards.every((item) => item.activeFromYear === 2411), true);
    assert.equal(isActive(spawned.hazards[0]!, 2410), false);
    assert.equal(isActive(spawned.hazards[0]!, 2411), true);
  });

  it("remembers a scanned hazard, marks it stale, and drops it when the scanner covers the empty disc", () => {
    const field = hazard("hazard-9", 100, 100, 40);
    const first = detectHazards({
      year: 2401,
      edge,
      hazards: [field],
      sources: [{ name: "Home", x: 100, y: 200, range: 70 }],
      fleetPositions: [],
      intel: {},
    });
    assert.deepEqual(first.detected, ["hazard-9"]);
    const missed = detectHazards({
      year: 2402,
      edge,
      hazards: [],
      sources: [{ name: "Home", x: 400, y: 400, range: 10 }],
      fleetPositions: [],
      intel: first.intel,
    });
    assert.equal(missed.intel["hazard-9"]?.stale, true);
    assert.deepEqual(missed.gone, []);
    const covered = detectHazards({
      year: 2403,
      edge,
      hazards: [],
      sources: [{ name: "Home", x: 100, y: 200, range: 70 }],
      fleetPositions: [],
      intel: missed.intel,
    });
    assert.deepEqual(covered.gone, ["hazard-9"]);
    assert.equal(covered.intel["hazard-9"], undefined);
  });

  it("renders the asteroid messages", () => {
    assert.deepEqual(hazardDetectedMessage({ source: "Home", kindLabel: "an asteroid field", radius: 40, x: 100, y: 100 }), {
      type: "hazardDetected",
      audience: "detecting player",
      text: "Scanners at Home detect an asteroid field, 40 ly across, near (100, 100).",
    });
    assert.equal(hazardGoneMessage({ kindLabel: "asteroid field", x: 100, y: 100 }).audience, "players who had it in intel");
    assert.match(hazardDamageMessage({ fleet: "Scout", x: 10, y: 20, damage: 80, shipsLost: 1 }).text, /80 damage, 1 ships lost/);
    assert.match(hazardEnteredMessage({ fleet: "Scout", kindLabel: "an asteroid field", effectLine: "It damages ships that cross it." }).text, /entered an asteroid field/);
  });
});

function hazard(id: string, x: number, y: number, radius: number, created = 2400, expires: number | null = null): Hazard {
  return { id, kind: "asteroidField", x, y, radius, createdYear: created, activeFromYear: created, expiresYear: expires };
}
