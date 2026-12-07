import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { BattlePlan, BattleRecord, BattleSetup } from "@jason-stars/contracts";

export type StoredBattle = {
  id: string;
  record: BattleRecord;
};

export class BattleStore {
  private battles = new Map<string, StoredBattle>();
  private plans = new Map<number, Map<string, BattlePlan>>();
  private next = 1;

  constructor(private readonly templates: BattlePlan[]) {}

  listBattles(): { id: string; seed: number; endReason: string; roundsFought: number; players: string[] }[] {
    return [...this.battles.values()].map((battle) => ({
      id: battle.id,
      seed: battle.record.seed,
      endReason: battle.record.result.endReason,
      roundsFought: battle.record.result.roundsFought,
      players: battle.record.players.map((player) => player.name),
    }));
  }

  getBattle(id: string): StoredBattle | undefined {
    return this.battles.get(id);
  }

  saveBattle(record: BattleRecord, id = `b${this.next++}`): StoredBattle {
    const stored = { id, record };
    this.battles.set(id, stored);
    return stored;
  }

  plansFor(player: number): BattlePlan[] {
    const owned = this.plans.get(player);
    if (!owned) {
      const seeded = new Map(this.templates.map((plan) => [plan.id, structuredClone(plan)]));
      this.plans.set(player, seeded);
      return [...seeded.values()];
    }
    return [...owned.values()];
  }

  savePlan(player: number, plan: BattlePlan): BattlePlan[] {
    const owned = new Map(this.plansFor(player).map((item) => [item.id, item]));
    if (plan.isDefault) {
      for (const item of owned.values()) {
        if (item.id !== plan.id && item.isDefault) owned.set(item.id, { ...item, isDefault: false });
      }
    }
    owned.set(plan.id, plan);
    this.plans.set(player, owned);
    return [...owned.values()];
  }

  deletePlan(player: number, id: string): { ok: true; plans: BattlePlan[] } | { ok: false; message: string } {
    if (id === "default") return { ok: false, message: "The Default plan cannot be deleted." };
    const owned = new Map(this.plansFor(player).map((item) => [item.id, item]));
    if (!owned.has(id)) return { ok: false, message: "No plan with that id." };
    owned.delete(id);
    this.plans.set(player, owned);
    return { ok: true, plans: [...owned.values()] };
  }
}

export function loadPlanTemplates(): BattlePlan[] {
  const dir = join(dirname(fileURLToPath(import.meta.url)), "../../engine/src/battle/plan-templates");
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => JSON.parse(readFileSync(join(dir, name), "utf8")) as BattlePlan);
}
