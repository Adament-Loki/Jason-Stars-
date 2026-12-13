import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { BattleSetup } from "@jason-stars/contracts";
import { runBattle, type DesignCatalog } from "../src/battle/index.js";
import { cloakDetectionWithIonic, ionicShieldsPerShip } from "../src/events/nebula.js";

const catalog: DesignCatalog = {
  parts: new Map([
    ["scout", { id: "scout", name: "Scout", kind: "hull", hullType: "Scout", mass: 8, armor: 20, shield: 75, initiative: 1, cost: { resources: 10, ironium: 4, boranium: 2, germanium: 4 } }],
    ["beam", { id: "beam", name: "Beam", kind: "component", mass: 1, isWeapon: true, power: 40, range: 6, weaponInitiative: 4, cost: { resources: 8, ironium: 0, boranium: 2, germanium: 2 } }],
    ["engine", { id: "engine", name: "Engine", kind: "component", mass: 4, engineRole: "travel", idealSpeed: 6, cost: { resources: 6, ironium: 0, boranium: 0, germanium: 4 } }],
  ]),
};

describe("ionic nebula", () => {
  it("floors the shield factor per ship and adds the cloak bonus", () => {
    assert.equal(ionicShieldsPerShip(75, 0.5), 37);
    assert.equal(ionicShieldsPerShip(75, 1), 75);
    assert.ok(Math.abs(cloakDetectionWithIonic(0.1, 0.2) - 0.3) < 1e-9);
  });

  it("halves shields in the fight and prints the banner", () => {
    const plain = runBattle(battle(), undefined, catalog);
    const nebula = runBattle(
      {
        ...battle(),
        environment: { hazards: [{ id: "hazard-1", kind: "ionicNebula" }], shieldFactor: 0.5, torpedoesDisabled: false },
      },
      undefined,
      catalog,
    );
    assert.equal(plain.banner, undefined);
    assert.match(nebula.banner ?? "", /shields are halved/);
    const plainShield = shieldDamage(plain);
    const nebulaShield = shieldDamage(nebula);
    assert.ok(plainShield > nebulaShield, `${plainShield} should exceed ${nebulaShield}`);
  });
});

function shieldDamage(record: ReturnType<typeof runBattle>): number {
  return record.rounds.log.reduce(
    (sum, round) => sum + round.events.reduce((inner, event) => inner + (event.type === "beam" ? event.shieldDmg : 0), 0),
    0,
  );
}

function battle(): BattleSetup {
  const plan = {
    schemaVersion: 1 as const,
    id: "p",
    name: "p",
    targets: [{ class: "any" as const }],
    tactic: "maximizeDamage" as const,
    attackWho: "enemies" as const,
  };
  return {
    schemaVersion: 1,
    seed: 3,
    location: { kind: "deepSpace" },
    players: [
      { num: 1, name: "One", race: { prt: "HE", lrts: [] } },
      { num: 2, name: "Two", race: { prt: "HE", lrts: [] } },
    ],
    designs: [
      { id: "d1", owner: 1, name: "d1", hullId: "scout", slots: [{ slotIndex: 1, componentId: "engine", count: 1 }, { slotIndex: 2, componentId: "beam", count: 1 }] },
      { id: "d2", owner: 2, name: "d2", hullId: "scout", slots: [{ slotIndex: 1, componentId: "engine", count: 1 }, { slotIndex: 2, componentId: "beam", count: 1 }] },
    ],
    fleets: [
      { id: "f1", owner: 1, fleetNum: 1, planId: "p", cargo: { ironium: 0, boranium: 0, germanium: 0, colonists: 0 }, tokens: [{ designId: "d1", quantity: 1, quantityDamaged: 0, damagePerShip: 0 }] },
      { id: "f2", owner: 2, fleetNum: 1, planId: "p", cargo: { ironium: 0, boranium: 0, germanium: 0, colonists: 0 }, tokens: [{ designId: "d2", quantity: 1, quantityDamaged: 0, damagePerShip: 0 }] },
    ],
    plans: [
      { owner: 1, plan: { ...plan, id: "p" } },
      { owner: 2, plan: { ...plan, id: "p" } },
    ],
  };
}
