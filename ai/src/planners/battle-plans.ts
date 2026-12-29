import type { BattlePlan } from "@jason-stars/contracts";
import type { World } from "../state/world.js";
import { note } from "../trace.js";
import type { StrategicPlan, TurnDraft } from "../types.js";
import { weaponMix } from "./combat.js";

export function planBattlePlans(world: World, plan: StrategicPlan, draft: TurnDraft): void {
  const attackWho = plan.preset === "militarist" || (plan.objective.attack ?? 0) >= 1.4 ? "enemiesAndNeutrals" : "enemies";
  ensure(world, draft, {
    schemaVersion: 1,
    id: "ai-sniper",
    name: "AI sniper",
    targets: [{ class: "bombersFreighters" }, { class: "armed" }],
    tactic: "maximizeDamageRatio",
    attackWho,
    range: { stance: "maxRange" },
    fireMode: "biggestThreat",
  });
  ensure(world, draft, {
    schemaVersion: 1,
    id: "ai-missiles",
    name: "AI missile wall",
    targets: [{ class: "armed" }, { class: "any" }],
    tactic: "maximizeDamage",
    attackWho,
    range: { stance: "allWeapons" },
    fireMode: "focus",
  });
  for (const fleet of world.fleets) {
    const mix = fleetMix(world, fleet.tokens.map((token) => token.designId));
    const planId = mix === "beam" ? "ai-sniper" : mix === "torpedo" ? "ai-missiles" : fleet.battlePlanId;
    if (!planId || planId === fleet.battlePlanId) continue;
    if (!knownPlan(world, draft, planId)) continue;
    draft.ops.push({ op: "setFleetBattlePlan", fleetId: fleet.id, planId });
    note(draft, `assigned ${fleet.id} to ${planId}`);
  }
}

function ensure(world: World, draft: TurnDraft, plan: BattlePlan): void {
  if (world.view.me.battlePlans.some((item) => item.id === plan.id)) return;
  if (draft.ops.some((op) => op.op === "createBattlePlan" && op.plan.id === plan.id)) return;
  draft.ops.push({ op: "createBattlePlan", plan });
  note(draft, `wrote battle plan ${plan.id}`);
}

function knownPlan(world: World, draft: TurnDraft, planId: string): boolean {
  return world.view.me.battlePlans.some((plan) => plan.id === planId)
    || draft.ops.some((op) => op.op === "createBattlePlan" && op.plan.id === planId);
}

function fleetMix(world: World, designIds: string[]): "beam" | "torpedo" | "mixed" {
  let beams = 0;
  let torpedoes = 0;
  for (const id of designIds) {
    const design = world.designs.find((item) => item.id === id);
    if (!design) continue;
    const mix = weaponMix(design);
    beams += mix.beams;
    torpedoes += mix.torpedoes;
  }
  if (beams > 0 && torpedoes === 0) return "beam";
  if (torpedoes > 0 && beams === 0) return "torpedo";
  return "mixed";
}
