import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { BattlePlan } from "@jason-stars/contracts";
import {
  attackWhoMode,
  primaryTarget,
  secondaryTarget,
  targetLabel,
  withAttackWho,
  withPlanTargets,
} from "../src/game/battle-plan-labels.ts";

const plan: BattlePlan = {
  schemaVersion: 1,
  id: "custom",
  name: "Custom",
  targets: [{ class: "armed", hullType: ["Scout"] }, { class: "any" }, { class: "freighters" }],
  tactic: "maximizeDamage",
  attackWho: "enemies",
};

describe("battle plan labels", () => {
  it("reads primary and secondary targets and keeps extra selectors", () => {
    assert.equal(primaryTarget(plan), "armed");
    assert.equal(secondaryTarget(plan), "any");
    assert.equal(targetLabel("bombersFreighters"), "Bombers and freighters");
    const next = withPlanTargets(plan, "starbase", "unarmed");
    assert.deepEqual(next.targets, [{ class: "starbase", hullType: ["Scout"] }, { class: "unarmed" }, { class: "freighters" }]);
  });

  it("drops later selectors when the secondary target is none", () => {
    const next = withPlanTargets(plan, "none", "any");
    assert.deepEqual(next.targets, [{ class: "none", hullType: ["Scout"] }]);
    assert.equal(secondaryTarget(next), "none");
  });

  it("stores a selected-player attack list", () => {
    const next = withAttackWho(plan, "players", [2, 3]);
    assert.equal(attackWhoMode(next.attackWho), "players");
    assert.deepEqual(next.attackWho, { players: [2, 3] });
    assert.equal(withAttackWho(plan, "nobody", [2]).attackWho, "nobody");
  });
});
