import type { BattlePlan, BattleSetup } from "@jason-stars/contracts";

const empty = { ironium: 0, boranium: 0, germanium: 0, colonists: 0 };

function plan(id: string): BattlePlan {
  return {
    schemaVersion: 1,
    id,
    name: "Default",
    isDefault: true,
    targets: [{ class: "armed" }, { class: "any" }],
    tactic: "maximizeDamage",
    attackWho: "enemies",
  };
}

/** A small armed-scout battle so the viewer can be opened with the lab flag off. */
export function demoSetup(): BattleSetup {
  return {
    schemaVersion: 1,
    seed: 7,
    location: { kind: "deepSpace", name: "Demo" },
    players: [
      { num: 1, name: "Blue", race: { prt: "HE", lrts: [] }, color: "#8eb6ff" },
      { num: 2, name: "Red", race: { prt: "HE", lrts: [] }, color: "#ff8e8e" },
    ],
    designs: [
      {
        id: "scout-1",
        owner: 1,
        name: "Blue Scout",
        hullId: "scout",
        slots: [
          { slotIndex: 1, componentId: "quick-jump-5", count: 1 },
          { slotIndex: 2, componentId: "disruptor", count: 1 },
        ],
      },
      {
        id: "scout-2",
        owner: 2,
        name: "Red Scout",
        hullId: "scout",
        slots: [
          { slotIndex: 1, componentId: "quick-jump-5", count: 1 },
          { slotIndex: 2, componentId: "disruptor", count: 1 },
        ],
      },
    ],
    fleets: [
      { id: "blue", owner: 1, fleetNum: 1, planId: "default", cargo: empty, tokens: [{ designId: "scout-1", quantity: 4, quantityDamaged: 0, damagePerShip: 0 }] },
      { id: "red", owner: 2, fleetNum: 1, planId: "default", cargo: empty, tokens: [{ designId: "scout-2", quantity: 4, quantityDamaged: 0, damagePerShip: 0 }] },
    ],
    plans: [
      { owner: 1, plan: plan("default") },
      { owner: 2, plan: plan("default") },
    ],
  };
}
