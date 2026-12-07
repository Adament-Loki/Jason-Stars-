import type { DesignSpec } from "@jason-stars/contracts";

export type BattlePlanRef = { id: string } | { inline: unknown };

export type BattleSummary = {
  winnerSide: number | null;
  rounds: number;
  sides: { survivors: { designId: string; count: number; damagePct: number }[]; damageDealt: number; costLost: number }[];
  log?: unknown;
};

export type BattleSimulator = {
  readonly version: string;
  simulate(input: {
    seed: number;
    sides: { name: string; plan?: BattlePlanRef; ships: { spec: DesignSpec; designId: string; count: number }[] }[];
    rounds?: number;
  }): BattleSummary;
};

let installed: BattleSimulator | null = null;

export function getBattleSimulator(): BattleSimulator | null {
  return installed;
}

export function registerBattleSimulator(simulator: BattleSimulator | null): void {
  installed = simulator;
}
