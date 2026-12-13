import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { BattleSetup } from "@jason-stars/contracts";
import { runBattle, type DesignCatalog } from "../src/battle/index.js";

const catalog: DesignCatalog = {
  parts: new Map([
    ["scout", { id: "scout", name: "Scout", kind: "hull", hullType: "Scout", mass: 8, armor: 80, initiative: 1, cost: { resources: 10, ironium: 4, boranium: 2, germanium: 4 } }],
    ["beam", { id: "beam", name: "Beam", kind: "component", mass: 1, isWeapon: true, power: 10, range: 6, weaponInitiative: 4, cost: { resources: 8, ironium: 0, boranium: 2, germanium: 2 } }],
    ["torp", { id: "torp", name: "Torpedo", kind: "component", mass: 2, isWeapon: true, power: 25, range: 5, accuracy: 0.8, weaponInitiative: 2, cost: { resources: 12, ironium: 8, boranium: 0, germanium: 4 } }],
    ["engine", { id: "engine", name: "Engine", kind: "component", mass: 4, engineRole: "travel", idealSpeed: 6, cost: { resources: 6, ironium: 0, boranium: 0, germanium: 4 } }],
  ]),
};

describe("methane cloud", () => {
  it("stops torpedoes and leaves beams, and lists the silenced slot", () => {
    const open = runBattle(battle(), undefined, catalog);
    const cloud = runBattle(
      { ...battle(), environment: { hazards: [{ id: "hazard-2", kind: "methaneCloud" }], shieldFactor: 1, torpedoesDisabled: true } },
      undefined,
      catalog,
    );
    assert.ok(count(open, "torpedo") > 0);
    assert.equal(count(cloud, "torpedo"), 0);
    assert.ok(count(cloud, "beam") > 0);
    assert.equal(open.banner, undefined);
    assert.match(cloud.banner ?? "", /torpedoes are disabled/);
    const silenced = cloud.tokens.flatMap((token) => token.weapons).filter((weapon) => weapon.disabled);
    assert.equal(silenced.length, 2);
    assert.equal(silenced.every((weapon) => weapon.kind === "torpedo"), true);
  });
});

function count(record: ReturnType<typeof runBattle>, kind: "beam" | "torpedo"): number {
  return record.rounds.log.reduce((sum, round) => sum + round.events.filter((event) => event.type === kind).length, 0);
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
  const slots = [
    { slotIndex: 1, componentId: "engine", count: 1 },
    { slotIndex: 2, componentId: "beam", count: 1 },
    { slotIndex: 3, componentId: "torp", count: 1 },
  ];
  return {
    schemaVersion: 1,
    seed: 4,
    location: { kind: "deepSpace" },
    players: [
      { num: 1, name: "One", race: { prt: "HE", lrts: [] } },
      { num: 2, name: "Two", race: { prt: "HE", lrts: [] } },
    ],
    designs: [
      { id: "d1", owner: 1, name: "d1", hullId: "scout", slots },
      { id: "d2", owner: 2, name: "d2", hullId: "scout", slots },
    ],
    fleets: [1, 2].map((owner) => ({
      id: `f${owner}`,
      owner,
      fleetNum: 1,
      planId: "p",
      cargo: { ironium: 0, boranium: 0, germanium: 0, colonists: 0 },
      tokens: [{ designId: `d${owner}`, quantity: 1, quantityDamaged: 0, damagePerShip: 0 }],
    })),
    plans: [
      { owner: 1, plan },
      { owner: 2, plan },
    ],
  };
}
