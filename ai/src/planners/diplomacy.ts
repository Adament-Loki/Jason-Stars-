import type { StrategicPlan, TurnDraft } from "../types.js";
import type { World } from "../state/world.js";

export function planDiplomacy(world: World, plan: StrategicPlan, draft: TurnDraft): void {
  const aggressive = plan.preset === "militarist" || (plan.objective.attack ?? 0) >= 1.4;
  if (!aggressive) return;
  const locked = lockedOf(world);
  const known = new Set<number>();
  for (const planet of world.seen) {
    if (planet.ownerKnown && planet.owner !== null && planet.owner !== world.me) known.add(planet.owner);
  }
  for (const fleet of world.view.fleets) {
    if (!fleet.owned && fleet.owner !== world.me) known.add(fleet.owner);
  }
  for (const player of world.view.players) {
    if (player.num !== world.me && player.status === "active") known.add(player.num);
  }
  for (const other of known) {
    if (locked.has(other)) continue;
    if (world.view.me.relations[String(other)] === "friend") continue;
    if (world.view.me.relations[String(other)] === "enemy") continue;
    draft.ops.push({ op: "setRelation", playerNum: other, relation: "enemy" });
  }
  for (const battlePlan of world.view.me.battlePlans) {
    if (battlePlan.attackWho === "enemiesAndNeutrals" || battlePlan.attackWho === "everyone") continue;
    draft.ops.push({ op: "updateBattlePlan", plan: { ...battlePlan, attackWho: "enemiesAndNeutrals" } });
  }
}

function lockedOf(world: World): Set<number> {
  const raw = world.view.derived?.lockedRelations;
  if (!Array.isArray(raw)) return new Set();
  return new Set(raw.filter((item): item is number => typeof item === "number"));
}
