import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defaultEventsConfig } from "../src/events/config.js";
import { applyCollision, collisionDue, eligibleCollisionWorlds, pickCollisionTarget, scheduleCollision, type CollisionWorld } from "../src/events/collision.js";
import { eventPreset } from "../src/events/rates.js";

describe("asteroid collision", () => {
  it("waits out the first years and the owned-world grace, and warns for one year", () => {
    let rolled = false;
    assert.equal(collisionDue({ year: 2405, startYear: 2400, rng: () => { rolled = true; return 0; }, settings: eventPreset("allHigh"), config: defaultEventsConfig }), false);
    assert.equal(rolled, false);
    assert.equal(collisionDue({ year: 2410, startYear: 2400, rng: () => 0, settings: eventPreset("allOff"), config: defaultEventsConfig }), false);
    assert.equal(collisionDue({ year: 2410, startYear: 2400, rng: () => 0, settings: eventPreset("allHigh"), config: defaultEventsConfig }), true);
    const young = world({ id: "p", owned: true, colonizedYear: 2400 });
    assert.deepEqual(eligibleCollisionWorlds([young], 2419, defaultEventsConfig), []);
    assert.equal(eligibleCollisionWorlds([young], 2420, defaultEventsConfig).length, 1);
    assert.deepEqual(scheduleCollision("p", 2420, defaultEventsConfig), { planetId: "p", scheduledYear: 2420, impactYear: 2421 });
  });

  it("applies the low end of every roll and skips colonists for AR", () => {
    const hit = applyCollision(world({ population: 1000, isAR: false, factories: 100, mines: 80, defenses: 40, concentration: { ironium: 90, boranium: 90, germanium: 90 } }), () => 0, defaultEventsConfig);
    assert.equal(hit.population, 950);
    assert.equal(hit.factories, 95);
    assert.equal(hit.mines, 76);
    assert.equal(hit.defenses, 38);
    assert.equal(hit.surface.ironium, 1000);
    assert.equal(hit.concentration.ironium, 100);
    const ar = applyCollision(world({ population: 1000, isAR: true }), () => 0, defaultEventsConfig);
    assert.equal(ar.population, 1000);
    assert.equal(ar.factories, 95);
  });

  it("can push surface minerals past any old cap", () => {
    const hit = applyCollision(world({ surface: { ironium: 2000, boranium: 0, germanium: 0 } }), () => 0, defaultEventsConfig);
    assert.equal(hit.surface.ironium, 3000);
  });

  it("picks an owned world when the share roll says so", () => {
    const owned = world({ id: "owned", owned: true, colonizedYear: 2400 });
    const wild = world({ id: "wild", owned: false });
    const rolls = [0, 0];
    const picked = pickCollisionTarget([owned, wild], () => rolls.shift() ?? 1, defaultEventsConfig);
    assert.equal(picked?.id, "owned");
  });
});

function world(partial: Partial<CollisionWorld> & { id?: string }): CollisionWorld {
  return {
    id: partial.id ?? "p",
    owned: partial.owned ?? false,
    colonizedYear: partial.colonizedYear ?? null,
    population: partial.population ?? 1000,
    isAR: partial.isAR ?? false,
    factories: partial.factories ?? 100,
    mines: partial.mines ?? 80,
    defenses: partial.defenses ?? 40,
    surface: partial.surface ?? { ironium: 0, boranium: 0, germanium: 0 },
    concentration: partial.concentration ?? { ironium: 20, boranium: 20, germanium: 20 },
  };
}
