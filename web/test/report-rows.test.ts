import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PlayerView } from "@jason-stars/contracts";
import { fleetReportRows, knownPlanetRows, planetReportRow, sortPlanetRows } from "../src/game/report-rows.ts";

describe("planet report rows", () => {
  it("shows owned and scanned values and hides unexplored planets", () => {
    const view = sampleView();
    const rows = knownPlanetRows(view, "all");
    assert.deepEqual(rows.map((row) => row.name).sort(), ["Bumgu", "Home", "Near"]);
    const home = planetReportRow(view, "home");
    assert.ok(home);
    assert.equal(home.owner, "You");
    assert.equal(home.hab, 64);
    assert.equal(home.population, 25000);
    assert.equal(home.ironium, "500 kT · 50%");
    assert.equal(home.mines, 10);
    assert.equal(home.queue, "Mines × 2");
    assert.equal(home.scanAge, "Current");
    const bumgu = planetReportRow(view, "bumgu");
    assert.ok(bumgu);
    assert.equal(bumgu.owner, "Uninhabited");
    assert.equal(bumgu.hab, -220);
    assert.equal(bumgu.ironium, "12 kT · 30%");
    assert.equal(bumgu.mines, null);
    assert.equal(bumgu.scanAge, "3 years ago");
    assert.equal(planetReportRow(view, "far"), null);
  });

  it("keeps contact planets known without showing unscanned values", () => {
    const contact = planetReportRow(sampleView(), "contact");
    assert.ok(contact);
    assert.equal(contact.hab, null);
    assert.equal(contact.habText, "Not scanned yet");
    assert.equal(contact.population, null);
    assert.equal(contact.ironium, "Not scanned yet");
    assert.equal(contact.owner, "Unknown");
  });

  it("filters tabs and sorts by habitability", () => {
    const view = sampleView();
    assert.deepEqual(knownPlanetRows(view, "yours").map((row) => row.name), ["Home"]);
    assert.deepEqual(knownPlanetRows(view, "others").map((row) => row.name).sort(), ["Bumgu", "Near"]);
    const sorted = sortPlanetRows(knownPlanetRows(view, "all"), "hab", false);
    assert.equal(sorted[0]?.name, "Bumgu");
    assert.equal(sorted.at(-1)?.name, "Near");
  });
});

describe("fleet report rows", () => {
  it("shows location, ships, and destination with names", () => {
    const rows = fleetReportRows(sampleView());
    const scout = rows.find((row) => row.name === "Scout");
    assert.ok(scout);
    assert.equal(scout.location, "Orbiting Home");
    assert.equal(scout.ships, 2);
    assert.equal(scout.destination, "Bumgu");
    const seen = rows.find((row) => row.name === "Seen fleet");
    assert.ok(seen);
    assert.equal(seen.owner, "Rival");
    assert.equal(seen.ships, 3);
    assert.equal(seen.destination, "Unknown");
    assert.equal(seen.location, "At Bumgu");
  });

  it("does not name an unexplored planet in a fleet destination", () => {
    const view = sampleView();
    const scout = view.fleets.find((fleet) => fleet.owned);
    assert.ok(scout && scout.owned);
    scout.waypoints[1] = { target: { kind: "planet", id: "far" }, warp: 6, task: { kind: "none" } };
    const row = fleetReportRows(view).find((item) => item.name === "Scout");
    assert.equal(row?.destination, "Unknown planet");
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
    players: [
      { num: 1, name: "Human", raceName: "Human", color: "#4ea1ff", status: "active", score: 0 },
      { num: 2, name: "Rival", raceName: "Rival", color: "#ff8844", status: "active", score: 0 },
    ],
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
    fleets: [
      {
        id: "fleet-1",
        owner: 1,
        name: "Scout",
        num: 1,
        x: 10,
        y: 20,
        orbiting: "home",
        owned: true,
        tokens: [{ designId: "d1", quantity: 2, damagedQuantity: 0, damagePerShip: 0 }],
        cargo: { ironium: 0, boranium: 0, germanium: 0, colonists: 0 },
        fuel: 100,
        waypoints: [
          { target: { kind: "planet", id: "home" }, warp: 6, task: { kind: "none" } },
          { target: { kind: "planet", id: "bumgu" }, warp: 6, task: { kind: "none" } },
        ],
        battlePlanId: "default",
        repeatOrders: false,
        heading: null,
        age: 0,
        idleTurns: 0,
      },
      {
        id: "fleet-9",
        owner: 2,
        x: 40,
        y: 50,
        owned: false,
        heading: null,
        designs: [{ designId: "d2", count: 3 }],
        massKt: 40,
      },
    ],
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
