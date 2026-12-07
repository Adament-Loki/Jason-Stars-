import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { foldRecord, type BattleRecord } from "../src/index.js";

const record: BattleRecord = {
  schemaVersion: 1,
  engineVersion: "test",
  configHash: "fnv1a:0",
  seed: 1,
  board: { width: 20, height: 20 },
  scale: { range: 1, movement: 1 },
  rounds: {
    max: 2,
    log: [
      {
        round: 1,
        events: [
          { seq: 1, type: "move", token: 1, from: [2, 8], to: [3, 8] },
          {
            seq: 2,
            type: "beam",
            token: 1,
            slot: 1,
            target: 2,
            from: [3, 8],
            to: [17, 11],
            distance: 14,
            shieldDmg: 0,
            armorDmg: 4,
            killed: 0,
            targetAfter: { quantity: 2, quantityDamaged: 2, damagePct: 20, shieldPool: 0 },
          },
        ],
      },
    ],
  },
  players: [
    { num: 1, name: "A", anchor: [2, 8], participant: true },
    { num: 2, name: "B", anchor: [17, 11], participant: true },
  ],
  hostility: { "1": [2], "2": [1] },
  tokens: [
    {
      id: 1,
      player: 1,
      fleetId: "a",
      designId: "d",
      designName: "Scout",
      hullId: "scout",
      start: [2, 8],
      quantity: 1,
      quantityDamaged: 0,
      damagePerShip: 0,
      armorPerShip: 20,
      shieldPool: 0,
      initiative: 1,
      movementQb: 4,
      mass: 12,
      isStarbase: false,
      weapons: [],
      plan: { tactic: "maximizeDamage", targets: [{ class: "any" }], attackWho: "enemies" },
    },
    {
      id: 2,
      player: 2,
      fleetId: "b",
      designId: "d",
      designName: "Scout",
      hullId: "scout",
      start: [17, 11],
      quantity: 2,
      quantityDamaged: 0,
      damagePerShip: 0,
      armorPerShip: 20,
      shieldPool: 10,
      initiative: 1,
      movementQb: 4,
      mass: 12,
      isStarbase: false,
      weapons: [],
      plan: { tactic: "disengage", targets: [{ class: "none" }], attackWho: "nobody" },
    },
  ],
  result: {
    endReason: "roundLimit",
    roundsFought: 1,
    byPlayer: {},
    survivors: [],
    salvage: { ironium: 0, boranium: 0, germanium: 0, depositedOnPlanet: false },
    cargoLost: {},
    techGainCandidates: [],
  },
};

describe("foldRecord", () => {
  it("starts on the anchors and applies events in sequence", () => {
    const start = foldRecord(record, 0);
    assert.deepEqual(start.tokens.map((token) => [token.id, token.x, token.y]), [[1, 2, 8], [2, 17, 11]]);
    const moved = foldRecord(record, 1);
    assert.equal(moved.tokens[0]?.x, 3);
    assert.equal(moved.tokens[1]?.shieldPool, 10);
    const hit = foldRecord(record, 2);
    assert.equal(hit.tokens[1]?.quantity, 2);
    assert.equal(hit.tokens[1]?.damagePct, 20);
    assert.equal(hit.tokens[1]?.shieldPool, 0);
    assert.equal(hit.round, 1);
  });
});
