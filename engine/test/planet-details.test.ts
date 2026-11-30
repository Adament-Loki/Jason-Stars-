import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { describePlanet, rollAttribute, rollConcentration, surfaceKt } from "../src/planet-details.js";

describe("planet environment rolls", () => {
  it("maps the generator ends onto the environment scale", () => {
    assert.equal(rollAttribute(() => 0), -200);
    assert.equal(rollAttribute(() => 0.999999), 200);
  });

  it("maps the generator ends onto concentration", () => {
    assert.equal(rollConcentration(() => 0), 5);
    assert.equal(rollConcentration(() => 0.999999), 100);
  });

  it("puts no surface at 5% and 1500 kt at 100%", () => {
    assert.equal(surfaceKt(5), 0);
    assert.equal(surfaceKt(100), 1500);
    assert.equal(surfaceKt(52.5), 750);
  });

  it("names a planet once and suffixes a repeat", () => {
    const draws = [0, 0, 0, 0, 0, 0, 0.2, 0.4, 0.6, 0.8, 0.1, 0.3];
    let index = 0;
    const rng = () => {
      const value = draws[index] ?? 0;
      index += 1;
      return value;
    };
    const taken = new Set<string>();
    const first = describePlanet(rng, taken);
    index = 0;
    const second = describePlanet(rng, taken);
    assert.equal(first.name, "Baba");
    assert.equal(second.name, "Baba 2");
    assert.equal(first.baseRadiation, rollAttribute(() => 0.2));
    assert.equal(first.baseGravity, rollAttribute(() => 0.4));
    assert.equal(first.baseTemperature, rollAttribute(() => 0.6));
    assert.equal(first.iron.concentration, rollConcentration(() => 0.8));
    assert.equal(first.iron.surfaceKt, surfaceKt(first.iron.concentration));
    assert.deepEqual(taken, new Set(["Baba", "Baba 2"]));
  });
});
