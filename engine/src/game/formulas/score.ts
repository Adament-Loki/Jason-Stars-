import type { GameEconomy } from "@jason-stars/contracts";
import { FIELDS } from "../../research/fields.js";
import type { PlayerState } from "@jason-stars/contracts";

export type ScoreParts = {
  planets: number;
  starbases: number;
  unarmed: number;
  escorts: number;
  capitals: number;
  resources: number;
  techSum: number;
  score: number;
};

/** Stars! score, with the eight-field tech total scaled from 42 back to 26. craig-stars formula, MIT. */
export function scoreEmpire(parts: Omit<ScoreParts, "score" | "techSum"> & { levels: PlayerState["research"]["level"] }, economy: GameEconomy): ScoreParts {
  let score = 0;
  let techSum = 0;
  for (const field of FIELDS) techSum += parts.levels[field] ?? 0;
  if (parts.planets + parts.unarmed + parts.escorts + parts.capitals > 0) {
    for (const field of FIELDS) {
      const level = parts.levels[field] ?? 0;
      if (level < 4) score += level;
      else if (level < 7) score += level * 2 - 3;
      else if (level < 10) score += level * 3 - 9;
      else score += level * 4 - 18;
    }
    score = Math.trunc((score * economy.scoreTechScaleNum) / economy.scoreTechScaleDen);
  }
  score += Math.trunc(parts.resources / economy.scoreResourcesPerPoint);
  score += parts.starbases * economy.scoreStarbase;
  score += Math.trunc(Math.min(parts.unarmed, parts.planets) / 2);
  score += Math.min(parts.escorts, parts.planets) * 2;
  if (parts.capitals > 0 && parts.planets > 0) {
    score += Math.trunc((8 * parts.capitals * parts.planets) / (parts.capitals + parts.planets));
  }
  return { ...parts, techSum, score };
}

export function planetPopScore(population: number, economy: GameEconomy): number {
  return Math.min(economy.scorePopCap, Math.trunc((population + economy.scorePopPerPoint - 1) / economy.scorePopPerPoint));
}
