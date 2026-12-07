import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DesignSpec } from "@jason-stars/contracts";
import { deriveMetrics } from "../src/design/metrics.js";

describe("sandbox metrics", () => {
  it("weights minerals and builds an equal-cost fleet", () => {
    const spec = blank();
    spec.cost = { resources: 100, ironium: 10, boranium: 0, germanium: 0 };
    spec.armor = 50;
    spec.shield = 10;
    spec.mass = 20;
    spec.rating = 8;
    spec.beamBonus = 1;
    spec.weapons = [{ partId: "laser", qty: 2, slotIndex: 1, power: 5, range: 1, initiative: 0, kind: "beam", accuracy: 0 }];
    const metrics = deriveMetrics(spec, { ironium: 1, boranium: 1, germanium: 1 }, 1000);
    assert.equal(metrics.costEq, 110);
    assert.equal(metrics.durability, 60);
    assert.equal(metrics.beamDamagePerRound, 10);
    assert.equal(metrics.fleetCount, 9);
    assert.equal(metrics.fleetDurability, 540);
  });
});

function blank(): DesignSpec {
  return {
    cost: { resources: 0, ironium: 0, boranium: 0, germanium: 0 },
    mass: 0,
    armor: 0,
    shield: 0,
    fuelCapacity: 0,
    fuelGeneration: 0,
    cargo: 0,
    maxWarp: null,
    idealWarp: null,
    rangeEmpty: null,
    rangeFull: null,
    ranges: [],
    jammer: 0,
    torpedoBonus: 0,
    beamBonus: 1,
    beamDefense: 1,
    cloakPercent: 0,
    cloakFullPercent: 0,
    initiative: 0,
    movement: 0,
    movementFull: 0,
    rating: 0,
    scanRange: 0,
    penScanRange: 0,
    hasWeapons: false,
    isStarbase: false,
    numTravelEngines: 0,
    travelEngineId: null,
    maneuverEngineId: null,
    weapons: [],
    requiredLevels: { energy: 0, weapons: 0, propulsion: 0, construction: 0, electronics: 0, biotechnology: 0, miniaturization: 0, planetary: 0 },
    utility: {
      mineLaying: 0,
      mining: 0,
      terraform: 0,
      colonizer: false,
      canJump: false,
      shipRepair: 0,
      dockCapacity: null,
      maxPopulation: 0,
      repairBonus: 0,
      rangeBonus: 0,
      stargateSafeMass: null,
      stargateSafeRange: null,
      massDriverSpeed: null,
    },
  };
}
