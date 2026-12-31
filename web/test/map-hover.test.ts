import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  HOVER_CARD_GAP,
  fleetHoverName,
  fleetShipCount,
  hoverBoxContains,
  placeHoverCard,
  planetHoverFromInfo,
  scanAgeText,
} from "../src/game/map-hover.ts";
import type { PlanetInfo } from "../src/game/planet-info.ts";

function info(partial: Partial<PlanetInfo>): PlanetInfo {
  return {
    id: "p1",
    status: "scanned",
    name: "World",
    x: 1,
    y: 2,
    owner: { name: "Uninhabited", color: null },
    hab: -20,
    immune: false,
    env: { grav: 1, temp: 2, rad: 3 },
    surface: { ironium: 10, boranium: 20, germanium: 30 },
    conc: { ironium: 40, boranium: 50, germanium: 60 },
    population: 1000,
    maxPop: null,
    resources: null,
    mines: null,
    factories: null,
    defenses: null,
    reportYear: 2400,
    ageYears: 2,
    starbase: null,
    queue: null,
    ...partial,
  };
}

describe("map hover card", () => {
  it("keeps the card off the cursor and inside the map", () => {
    const placed = placeHoverCard(40, 40, 220, 120, 640, 400);
    assert.equal(hoverBoxContains({ ...placed, width: 220, height: 120 }, 40, 40), false);
    assert.ok(placed.left >= 8);
    assert.ok(placed.top >= 8);
    assert.ok(placed.left + 220 <= 640 - 8);
    assert.ok(placed.top + 120 <= 400 - 8);

    const corner = placeHoverCard(620, 380, 220, 120, 640, 400);
    assert.equal(hoverBoxContains({ ...corner, width: 220, height: 120 }, 620, 380), false);
    assert.ok(corner.left + 220 <= 640 - 8 + 0.01);
    assert.ok(corner.top + 120 <= 400 - 8 + 0.01);
    assert.ok(corner.left <= 620 - HOVER_CARD_GAP || corner.top <= 380 - HOVER_CARD_GAP);
  });

  it("hides scanned fields on a contact and drops unexplored planets", () => {
    const contact = planetHoverFromInfo(info({
      status: "contact",
      hab: null,
      surface: null,
      conc: null,
      population: null,
      env: null,
    }));
    assert.equal(contact?.status, "contact");
    assert.equal(contact?.hab, null);
    assert.equal(contact?.surface, null);
    assert.equal(contact?.population, null);
    assert.equal(contact?.ownerName, null);
    assert.equal(planetHoverFromInfo(info({ status: "unexplored", hab: null, surface: null })), null);
  });

  it("names owned fleets and hides an unknown ship count", () => {
    assert.equal(fleetHoverName(true, "Scout"), "Scout");
    assert.equal(fleetHoverName(false, null), "Seen fleet");
    assert.equal(fleetShipCount(true, [{ quantity: 2 }, { quantity: 1 }], null), 3);
    assert.equal(fleetShipCount(false, null, [{ count: 4 }]), 4);
    assert.equal(fleetShipCount(false, null, []), null);
    assert.equal(scanAgeText("owned", 2402, 0), "Current");
    assert.equal(scanAgeText("scanned", 2400, 2), "Scanned in 2400 · 2 years ago");
    assert.equal(scanAgeText("contact", 2400, 2), null);
  });
});
