import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { PersonaPreset } from "@jason-stars/contracts";

export type TacticsConfig = {
  riskWeight: Record<PersonaPreset, number>;
  detourLimit: number;
  asteroid: { safeWarp: number; perLyChance: number; perHitDamage: number; damageFactor: number };
  artifact: { chance: Record<"off" | "low" | "medium" | "high", number>; floor: number; nextLevelShare: number };
  traderValue: Record<PersonaPreset, number>;
  ionicShieldFactor: number;
  simSamples: number;
  packetSurplus: number;
  traderRange: number;
};

let cached: TacticsConfig | null = null;

export function tactics(): TacticsConfig {
  if (cached) return cached;
  cached = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../config/tactics.json"), "utf8")) as TacticsConfig;
  return cached;
}
