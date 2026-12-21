import { isTeammate, knownPlayers, lockedPlayers, relationTo } from "../relations.js";
import type { World } from "../state/world.js";
import { note } from "../trace.js";
import type { StrategicPlan, TurnDraft } from "../types.js";

export function planDiplomacy(world: World, plan: StrategicPlan, draft: TurnDraft): void {
  const aggressive = plan.preset === "militarist" || (plan.objective.attack ?? 0) >= 1.4;
  const locked = lockedPlayers(world);
  const struck = attackers(world);
  for (const other of knownPlayers(world)) {
    if (locked.has(other) || isTeammate(world, other)) continue;
    const current = relationTo(world, other);
    if (current === "friend" && !aggressive) {
      note(draft, `kept alliance with player ${other}`);
      continue;
    }
    if (current === "friend" && aggressive) {
      draft.ops.push({ op: "setRelation", playerNum: other, relation: "enemy" });
      note(draft, `broke alliance with player ${other}`);
      continue;
    }
    if (current === "enemy") continue;
    if (aggressive || struck.has(other)) {
      draft.ops.push({ op: "setRelation", playerNum: other, relation: "enemy" });
      note(draft, `declared player ${other} an enemy`);
    }
  }
  if (!aggressive) return;
  for (const battlePlan of world.view.me.battlePlans) {
    if (battlePlan.attackWho === "enemiesAndNeutrals" || battlePlan.attackWho === "everyone") continue;
    draft.ops.push({ op: "updateBattlePlan", plan: { ...battlePlan, attackWho: "enemiesAndNeutrals" } });
  }
}

function attackers(world: World): Set<number> {
  const hit = new Set<number>();
  for (const message of world.view.messages) {
    if (message.type !== "bombed" && message.type !== "invaded" && message.type !== "battle") continue;
    const player = message.payload.player ?? message.payload.attacker;
    if (typeof player === "number" && player !== world.me) hit.add(player);
  }
  return hit;
}
