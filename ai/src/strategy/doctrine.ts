import type { StrategicPlan } from "../types.js";
import { round3 } from "./persona.js";

const DOCTRINE: Record<string, { expand?: number; attack?: number; defend?: number; research?: number; colonize?: number }> = {
  HE: { expand: 1.25, colonize: 1.3 },
  AR: { defend: 1.35 },
  JoAT: { expand: 1.1 },
  IL: { expand: 1.05, research: 1.05 },
  WM: { attack: 1.35 },
};

export function applyDoctrine(plan: StrategicPlan, prt: string): StrategicPlan {
  const row = DOCTRINE[prt];
  if (!row) return plan;
  const next = {
    ...plan,
    objective: { ...plan.objective },
    mission: { ...plan.mission },
  };
  if (row.expand) next.objective.expand = round3((next.objective.expand ?? 1) * row.expand);
  if (row.attack) next.objective.attack = round3((next.objective.attack ?? 1) * row.attack);
  if (row.defend) next.objective.defend = round3((next.objective.defend ?? 1) * row.defend);
  if (row.research) next.objective.research = round3((next.objective.research ?? 1) * row.research);
  if (row.colonize) next.mission.colonize = round3((next.mission.colonize ?? 1) * row.colonize);
  return next;
}
