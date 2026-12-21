import type { StrategicPlan } from "../types.js";
import { round3 } from "./persona.js";

export type Frontier = {
  explored: number;
  owned: number;
  enemies: number;
  hostilePressure: number;
};

export function choosePhase(year: number, frontier: Frontier): { phase: string; reason: string } {
  const turn = Math.max(0, year - 2400);
  if (turn <= 50 && frontier.owned <= 3 && frontier.hostilePressure >= 0.5) {
    return { phase: "fortification", reason: "The start is already under pressure." };
  }
  if (turn <= 25) return { phase: "early_expansion", reason: "Explore and expand the nearby region." };
  if (turn <= 50) return { phase: "industrial_buildout", reason: "Develop and strengthen the region." };
  if (turn <= 100) return { phase: "fortification", reason: "Fortify and industrialize." };
  if (frontier.enemies > 0) return { phase: "opportunistic_war", reason: "Known rivals are in contact." };
  return { phase: "midgame", reason: "The opening clock is finished." };
}

export function applyPhase(plan: StrategicPlan, phase: string): StrategicPlan {
  const next = { ...plan, objective: { ...plan.objective }, mission: { ...plan.mission }, planet: { ...plan.planet }, phase };
  if (phase === "early_expansion") {
    scale(next.objective, "expand", 1.2);
    scale(next.objective, "scout", 1.15);
    scale(next.mission, "colonize", 1.2);
    scale(next.mission, "scan", 1.15);
  } else if (phase === "industrial_buildout") {
    scale(next.objective, "develop", 1.2);
    scale(next.planet, "factories", 1.15);
    scale(next.planet, "mines", 1.1);
  } else if (phase === "fortification") {
    scale(next.objective, "defend", 1.25);
    scale(next.planet, "defenses", 1.2);
    scale(next.mission, "defend", 1.15);
  } else if (phase === "opportunistic_war") {
    scale(next.objective, "attack", 1.2);
    scale(next.mission, "attack", 1.2);
  } else if (phase === "tech_acceleration") {
    scale(next.objective, "research", 1.2);
    scale(next.planet, "research", 1.15);
  }
  return next;
}

export function stageHabFloor(year: number): number {
  const turn = Math.max(0, year - 2400);
  if (turn < 5) return 60;
  if (turn < 10) return 60;
  if (turn < 15) return 50;
  if (turn < 25) return 35;
  return 30;
}

function scale(table: Record<string, number>, key: string, factor: number): void {
  table[key] = round3((table[key] ?? 1) * factor);
}
