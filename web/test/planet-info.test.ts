import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PlayerView } from "@jason-stars/contracts";
import { habitabilityLabel, planetInfo } from "../src/game/planet-info.ts";

describe("planetInfo", () => {
  it("reads an owned planet from the view, including derived stats", () => {
    const info = planetInfo(sampleView(), "home");
    assert.ok(info);
    assert.equal(info.status, "owned");
    assert.equal(info.owner.name, "Human");
    assert.equal(info.owner.color, "#4ea1ff");
    assert.equal(info.hab, 64);
    assert.equal(info.ageYears, 0);
    assert.equal(info.population, 25000);
    assert.equal(info.maxPop, 1000000);
    assert.equal(info.resources, 120);
    assert.equal(info.mines, 10);
    assert.equal(info.factories, 10);
    assert.equal(info.defenses, 4);
    assert.equal(info.starbase, "Starbase · 0% damage");
    assert.deepEqual(info.queue, [{ kind: "mines", quantity: 2 }]);
    assert.deepEqual(info.surface, { ironium: 500, boranium: 400, germanium: 300 });
  });

  it("reads a scanned unowned planet and rounds intel surface minerals to whole kT", () => {
    const info = planetInfo(sampleView(), "bumgu");
    assert.ok(info);
    assert.equal(info.status, "scanned");
    assert.equal(info.owner.name, "Uninhabited");
    assert.equal(info.hab, -220);
    assert.equal(info.reportYear, 2400);
    assert.equal(info.ageYears, 3);
    assert.deepEqual(info.env, { grav: 40, temp: 180, rad: -10 });
    assert.deepEqual(info.surface, { ironium: 12, boranium: 8, germanium: 3 });
    assert.deepEqual(info.conc, { ironium: 30, boranium: 20, germanium: 15 });
    assert.equal(info.population, 0);
    assert.equal(info.mines, null);
    assert.equal(info.queue, null);
  });

  it("treats intel without an environment as contact and hides scanned fields", () => {
    const info = planetInfo(sampleView(), "contact");
    assert.ok(info);
    assert.equal(info.status, "contact");
    assert.equal(info.env, null);
    assert.equal(info.hab, null);
    assert.equal(info.surface, null);
    assert.equal(info.population, null);
    assert.equal(info.owner.name, "Unknown");
    assert.equal(info.ageYears, 1);
  });

  it("treats a planet with no intel as unexplored", () => {
    const info = planetInfo(sampleView(), "far");
    assert.ok(info);
    assert.equal(info.status, "unexplored");
    assert.equal(info.env, null);
    assert.equal(info.hab, null);
    assert.equal(info.surface, null);
    assert.equal(info.reportYear, null);
    assert.equal(info.ageYears, 0);
  });

  it("formats habitability, hostile, immune, and unknown readouts", () => {
    assert.equal(habitabilityLabel(64, false), "Habitable +64%");
    assert.equal(habitabilityLabel(-220, false), "Hostile −220%");
    assert.equal(habitabilityLabel(0, false), "Habitable +0%");
    assert.equal(habitabilityLabel(null, false), "—");
    assert.equal(habitabilityLabel(12, true), "Immune");
  });
});

function sampleView(): PlayerView {
  return {
    schema: "playerView",
    schemaVersion: 1,
    gameId: "g1",
    year: 2403,
    stateVersion: 1,
    rulesVersion: "test",
    me: {
      num: 1,
      race: { name: "Human" },
      raceSpec: { immune: [false, false, false] },
      research: {},
      relations: {},
      battlePlans: [],
      designSlots: { ship: [0, 16], starbase: [0, 10] },
      stats: { score: 0, rank: 1 },
    },
    players: [{ num: 1, name: "Human", raceName: "Human", color: "#4ea1ff", status: "active", score: 0 }],
    planets: [
      {
        id: "home",
        name: "Home",
        x: 10,
        y: 20,
        homeworld: true,
        owner: 1,
        owned: true,
        env: { grav: 100, temp: 100, rad: 100 },
        baseEnv: { grav: 100, temp: 100, rad: 100 },
        conc: { ironium: 50, boranium: 40, germanium: 30 },
        surface: { ironium: 500, boranium: 400, germanium: 300 },
        population: 25000,
        factories: 10,
        mines: 10,
        defenses: 4,
        scanner: true,
        starbase: { designId: "sb1", damage: 0 },
        queue: [{ kind: "mines", quantity: 2 }],
        leftoverToResearch: false,
        packetTarget: null,
        routeTarget: null,
        terraformedDelta: { grav: 0, temp: 0, rad: 0 },
        bombedThisYear: false,
        settledYear: 2400,
        mineYears: { ironium: 0, boranium: 0, germanium: 0 },
      },
      {
        id: "bumgu",
        name: "Bumgu",
        x: 40,
        y: 50,
        owned: false,
        intel: {
          planetId: "bumgu",
          reportYear: 2400,
          owner: null,
          ownerKnown: true,
          env: { grav: 40, temp: 180, rad: -10 },
          conc: { i: 30, b: 20, g: 15 },
          surface: { i: 12.4, b: 7.6, g: 2.5 },
          population: 0,
          habForMe: -220,
        },
      },
      {
        id: "contact",
        name: "Near",
        x: 12,
        y: 22,
        owned: false,
        intel: {
          planetId: "contact",
          reportYear: 2402,
          owner: null,
          ownerKnown: false,
        },
      },
      {
        id: "far",
        name: "Far",
        x: 900,
        y: 900,
        owned: false,
        intel: null,
      },
    ],
    fleets: [],
    designs: {
      own: [{ id: "sb1", name: "Starbase", kind: "starbase" }],
      intel: [],
    },
    minefields: [],
    wormholes: [],
    packets: [],
    salvage: [],
    hazards: [],
    sensors: [],
    mysteryTraders: [],
    derived: {
      habForMe: { home: 64, bumgu: -220 },
      planets: { home: { resources: 120, maxPop: 1000000 } },
    },
  } as unknown as PlayerView;
}
