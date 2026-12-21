import type { ResearchField } from "@jason-stars/contracts";
import { FIELDS8, type StrategicPlan, type TurnDraft } from "../types.js";
import type { World } from "../state/world.js";

export function planResearch(world: World, plan: StrategicPlan, draft: TurnDraft): void {
  const allocation = split(plan, world.view.me.research.level);
  const budgetPct = plan.preset === "technologist" ? 15 : plan.objective.research && plan.objective.research >= 1.4 ? 25 : plan.budgetPct;
  if (world.generalized) {
    const primary = bestField(plan);
    draft.ops.push({
      op: "setResearch",
      budgetPct,
      allocation,
      grPrimary: primary,
    });
    return;
  }
  draft.ops.push({ op: "setResearch", budgetPct, allocation });
}

function split(plan: StrategicPlan, levels?: Record<string, number>): Record<ResearchField, number> {
  const weights = FIELDS8.map((field) => {
    const base = Math.max(0.05, plan.research[field] ?? 1);
    if (plan.preset === "militarist" && field === "propulsion" && (levels?.propulsion ?? 0) < 10) return base * 4;
    if (plan.preset !== "technologist" || !levels) return base;
    const lowest = Math.min(...FIELDS8.map((item) => levels[item] ?? 0));
    return (levels[field] ?? 0) <= lowest ? base * 3 : base;
  });
  const total = weights.reduce((sum, value) => sum + value, 0);
  const raw = weights.map((value) => (value / total) * 100);
  const floors = raw.map((value) => Math.floor(value));
  let left = 100 - floors.reduce((sum, value) => sum + value, 0);
  const order = raw
    .map((value, index) => ({ index, frac: value - Math.floor(value) }))
    .sort((leftRow, rightRow) => rightRow.frac - leftRow.frac || leftRow.index - rightRow.index);
  for (const row of order) {
    if (left <= 0) break;
    floors[row.index] = (floors[row.index] ?? 0) + 1;
    left -= 1;
  }
  const allocation = {} as Record<ResearchField, number>;
  FIELDS8.forEach((field, index) => {
    allocation[field] = floors[index] ?? 0;
  });
  return allocation;
}

function bestField(plan: StrategicPlan): ResearchField {
  let best: ResearchField = "energy";
  let score = -1;
  for (const field of FIELDS8) {
    const weight = plan.research[field] ?? 1;
    if (weight > score) {
      best = field;
      score = weight;
    }
  }
  return best;
}
