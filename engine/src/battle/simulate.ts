import type { BattleConfig, BattleRecord, BattleSetup } from "@jason-stars/contracts";
import type { DesignCatalog } from "./design-stats.js";
import { runBattle } from "./run.js";

export type BattleSummary = {
  seed: number;
  endReason: BattleRecord["result"]["endReason"];
  roundsFought: number;
  shipsLost: Record<string, number>;
  survivors: Record<string, number>;
};

export function summarize(record: BattleRecord): BattleSummary {
  const shipsLost: Record<string, number> = {};
  const survivors: Record<string, number> = {};
  for (const [player, result] of Object.entries(record.result.byPlayer)) shipsLost[player] = result.shipsLost;
  for (const token of record.tokens) {
    const left = record.result.survivors.find((survivor) => survivor.token === token.id);
    survivors[String(token.player)] = (survivors[String(token.player)] ?? 0) + (left?.quantity ?? 0);
  }
  return { seed: record.seed, endReason: record.result.endReason, roundsFought: record.result.roundsFought, shipsLost, survivors };
}

export function simulateMany(
  setup: BattleSetup,
  seeds: readonly number[],
  config?: Partial<BattleConfig>,
  catalog?: DesignCatalog,
): { battles: BattleSummary[]; wins: Record<string, number>; draws: number } {
  const battles = seeds.map((seed) => summarize(runBattle({ ...setup, seed }, config, catalog)));
  const wins: Record<string, number> = {};
  let draws = 0;
  for (const battle of battles) {
    const standing = Object.entries(battle.survivors).filter(([, qty]) => qty > 0);
    if (standing.length !== 1) {
      draws += 1;
      continue;
    }
    const winner = standing[0]?.[0];
    if (!winner) continue;
    wins[winner] = (wins[winner] ?? 0) + 1;
  }
  return { battles, wins, draws };
}

export function equalCostMatch(input: {
  setup: BattleSetup;
  budget: number;
  left: { player: number; designId: string; cost: number };
  right: { player: number; designId: string; cost: number };
  seeds: readonly number[];
  config?: Partial<BattleConfig>;
  catalog?: DesignCatalog;
}): { leftQty: number; rightQty: number; wins: Record<string, number>; draws: number } {
  const leftQty = Math.max(1, Math.floor(input.budget / Math.max(1, input.left.cost)));
  const rightQty = Math.max(1, Math.floor(input.budget / Math.max(1, input.right.cost)));
  const setup: BattleSetup = {
    ...input.setup,
    fleets: input.setup.fleets.map((fleet) => ({
      ...fleet,
      tokens: fleet.tokens.map((token) => {
        if (fleet.owner === input.left.player && token.designId === input.left.designId) return { ...token, quantity: leftQty };
        if (fleet.owner === input.right.player && token.designId === input.right.designId) return { ...token, quantity: rightQty };
        return token;
      }),
    })),
  };
  const result = simulateMany(setup, input.seeds, input.config, input.catalog);
  return { leftQty, rightQty, wins: result.wins, draws: result.draws };
}
