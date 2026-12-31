import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CONTACT_COLOR,
  FRIEND_COLOR,
  MINERAL_BAR_MAX_HEIGHT,
  NAME_ZOOM_ON_FACTOR,
  NOINFO_COLOR,
  POP_RADIUS_MAX,
  POP_RADIUS_MIN,
  SCANNED_COLOR,
  UNINHABITED_COLOR,
  VALUE_BAD_COLOR,
  VALUE_GOOD_COLOR,
  VALUE_RADIUS_MAX,
  VALUE_RADIUS_MIN,
  mapLegend,
  mineralBarHeight,
  mineralBars,
  namesVisible,
  populationColor,
  populationRadius,
  scannedKnown,
  valueRadius,
  type PlanetDisplay,
} from "../src/game/map-view-mode.ts";

function display(partial: Partial<PlanetDisplay>): PlanetDisplay {
  return {
    status: "scanned",
    name: "World",
    ownerColor: null,
    owned: false,
    relation: null,
    hab: null,
    surface: null,
    conc: null,
    population: null,
    ...partial,
  };
}

describe("map view mode mapping", () => {
  it("grows value circles with habitability and keeps the ends", () => {
    assert.equal(valueRadius(0), VALUE_RADIUS_MIN);
    assert.equal(valueRadius(100), VALUE_RADIUS_MAX);
    assert.equal(valueRadius(-100), VALUE_RADIUS_MAX);
    assert.equal(valueRadius(250), VALUE_RADIUS_MAX);
    assert.ok(valueRadius(40) > valueRadius(10));
    assert.ok(valueRadius(-40) > valueRadius(-10));
  });

  it("grows population circles with population", () => {
    assert.equal(populationRadius(0), POP_RADIUS_MIN);
    assert.equal(populationRadius(1_000_000), POP_RADIUS_MAX);
    assert.equal(populationRadius(4_000_000), POP_RADIUS_MAX);
    assert.ok(populationRadius(250_000) > populationRadius(10_000));
  });

  it("scales mineral bars and leaves empty minerals blank", () => {
    assert.equal(mineralBarHeight(0, 1500), 0);
    assert.equal(mineralBarHeight(1500, 1500), MINERAL_BAR_MAX_HEIGHT);
    assert.equal(mineralBarHeight(3000, 1500), MINERAL_BAR_MAX_HEIGHT);
    assert.ok(mineralBarHeight(750, 1500) > mineralBarHeight(150, 1500));
    const bars = mineralBars({ ironium: 1500, boranium: 0, germanium: 750 }, 1500);
    assert.equal(bars.length, 3);
    assert.equal(bars[1]?.height, 0);
    assert.equal(bars[0]?.height, MINERAL_BAR_MAX_HEIGHT);
  });

  it("colours population by ownership and relation", () => {
    assert.equal(populationColor(display({ owned: true, ownerColor: "#112233", relation: "self" })), "#112233");
    assert.equal(populationColor(display({ relation: "friend", population: 1000 })), FRIEND_COLOR);
    assert.equal(populationColor(display({ relation: "enemy", population: 1000 })), "#f0a0a0");
    assert.equal(populationColor(display({ population: 0 })), UNINHABITED_COLOR);
    assert.equal(populationColor(display({ relation: null, population: 1000 })), UNINHABITED_COLOR);
  });

  it("shows names only after the zoom threshold and only for known planets", () => {
    assert.equal(namesVisible(1, 1), false);
    assert.equal(namesVisible(NAME_ZOOM_ON_FACTOR, 1), true);
    assert.equal(scannedKnown("owned"), true);
    assert.equal(scannedKnown("scanned"), true);
    assert.equal(scannedKnown("contact"), false);
    assert.equal(scannedKnown("unexplored"), false);
  });

  it("keeps contact and no-info colours neutral", () => {
    assert.equal(CONTACT_COLOR, "#6d788c");
    assert.equal(NOINFO_COLOR, "#5c677a");
    assert.equal(SCANNED_COLOR, "#f5f8ff");
    assert.equal(VALUE_GOOD_COLOR, "#3dcc6a");
    assert.equal(VALUE_BAD_COLOR, "#e05555");
    assert.deepEqual(mapLegend("value"), ["Habitable", "Hostile", "Larger circle means a stronger reading"]);
  });
});
