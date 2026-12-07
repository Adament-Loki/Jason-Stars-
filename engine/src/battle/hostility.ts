import type { BattlePlan, BattleSetup, RelationStatus } from "@jason-stars/contracts";

export type Hostility = Map<number, Set<number>>;

export function relationBetween(
  relations: BattleSetup["relations"],
  a: number,
  b: number,
): RelationStatus {
  const found = relations?.find(
    (relation) =>
      (relation.a === a && relation.b === b) || (relation.a === b && relation.b === a),
  );
  return found?.status ?? "enemy";
}

export function attacksPlayer(plan: BattlePlan, relation: RelationStatus, other: number): boolean {
  if (plan.attackWho === "nobody") return false;
  if (plan.attackWho === "enemies") return relation === "enemy";
  if (plan.attackWho === "enemiesAndNeutrals") return relation === "enemy" || relation === "neutral";
  if (plan.attackWho === "everyone") return true;
  return plan.attackWho.players.includes(other);
}

export function primaryIsNone(plan: BattlePlan): boolean {
  return plan.targets[0]?.class === "none";
}

/**
 * Orders, then retaliation, then friend support.
 * A starbase cannot start a battle. Returns an empty graph when nobody can start one.
 */
export function buildHostility(input: {
  players: readonly number[];
  relations?: BattleSetup["relations"];
  fleets: readonly {
    owner: number;
    armed: boolean;
    starbase: boolean;
    plan: BattlePlan;
  }[];
  starbaseCanInitiate: boolean;
}): { fight: boolean; hostility: Hostility } {
  const hostility: Hostility = new Map(input.players.map((num) => [num, new Set<number>()]));
  let canStart = false;
  for (const fleet of input.fleets) {
    if (!fleet.armed || primaryIsNone(fleet.plan)) continue;
    const starts = fleet.starbase ? input.starbaseCanInitiate : true;
    for (const other of input.players) {
      if (other === fleet.owner) continue;
      const relation = relationBetween(input.relations, fleet.owner, other);
      if (!attacksPlayer(fleet.plan, relation, other)) continue;
      if (starts && fleet.plan.attackWho !== "nobody") canStart = true;
      hostility.get(fleet.owner)?.add(other);
    }
  }
  if (!canStart) {
    for (const targets of hostility.values()) targets.clear();
    return { fight: false, hostility };
  }
  for (const [owner, targets] of hostility) {
    for (const target of targets) hostility.get(target)?.add(owner);
  }
  const ordered = [...input.players].sort((a, b) => a - b);
  let changed = true;
  while (changed) {
    changed = false;
    for (const num of ordered) {
      const own = hostility.get(num);
      if (!own || own.size > 0) continue;
      const inherited = new Set<number>();
      let friendsFight = false;
      for (const friend of ordered) {
        if (friend === num) continue;
        if (relationBetween(input.relations, num, friend) !== "friend") continue;
        if (inherited.has(friend)) {
          friendsFight = true;
          break;
        }
        for (const target of hostility.get(friend) ?? []) {
          if (target !== num) inherited.add(target);
        }
      }
      if (friendsFight) continue;
      if (inherited.size > 0) {
        hostility.set(num, inherited);
        changed = true;
      }
    }
  }
  const fight = [...hostility.values()].some((targets) => targets.size > 0);
  return { fight, hostility };
}
