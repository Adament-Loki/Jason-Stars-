import type { ResearchConfig } from "./config.js";
import { levelCost, sumLevels, type CostTable } from "./costs.js";
import { evenAllocation, planResearchSpend } from "./allocate.js";
import { FIELDS, emptyLevels, type Field } from "./fields.js";
import { requirementLevels } from "./combined.js";
import type { TechPart } from "./library.js";

export type ResearchState = {
  level: Record<Field, number>;
  progress: Record<Field, number>;
  budgetPct: number;
  allocation: Record<Field, number>;
  locks: Record<Field, boolean>;
  grPrimary: Field;
  lastPool: number;
  lastShares: Record<Field, number>;
  lastTurnAllocation: Record<Field, number>;
  treasury: number;
};

export type ResearchEvent =
  | { type: "level"; field: Field; level: number }
  | { type: "unlock"; partId: string; name: string };

export type TurnResult = {
  state: ResearchState;
  spent: number;
  refunded: number;
  events: ResearchEvent[];
};

export function initialResearchState(options: {
  config: ResearchConfig;
  startingTech?: Record<Field, number>;
  budgetPct?: number;
  allocation?: Record<Field, number>;
  grPrimary?: Field;
}): ResearchState {
  const level = emptyLevels(0);
  const starting = options.startingTech ?? emptyLevels(0);
  for (const field of FIELDS) {
    const value = starting[field] ?? 0;
    level[field] = Math.max(0, Math.min(options.config.maxLevel, Math.trunc(value)));
  }
  const allocation = options.allocation ?? evenAllocation();
  return {
    level,
    progress: emptyLevels(0),
    budgetPct: options.budgetPct ?? options.config.researchBudget.defaultPct,
    allocation,
    locks: emptyLocks(),
    grPrimary: options.grPrimary ?? "energy",
    lastPool: 0,
    lastShares: emptyLevels(0),
    lastTurnAllocation: { ...allocation },
    treasury: 0,
  };
}

export function effectiveTechLevel(part: Pick<TechPart, "techLevel" | "techByPRT">, prt: string): Record<Field, number> {
  const levels = { ...part.techLevel };
  const override = part.techByPRT[prt];
  if (!override) return levels;
  for (const field of FIELDS) {
    const value = override[field];
    if (value !== undefined) levels[field] = value;
  }
  return levels;
}

export function applyResearchTurn(options: {
  state: ResearchState;
  resources: number;
  config: ResearchConfig;
  costs: CostTable;
  factors: Record<Field, number>;
  slowTech: boolean;
  generalized: boolean;
  prt: string;
  parts?: readonly Pick<TechPart, "id" | "name" | "techLevel" | "techByPRT" | "mtOnly" | "acquisition" | "constituents">[];
}): TurnResult {
  const before = options.parts ? unlockedIds(options.parts, options.state.level, options.prt, options.config) : new Set<string>();
  const plan = planResearchSpend({
    resources: options.resources,
    budgetPct: options.state.budgetPct,
    allocation: options.state.allocation,
    levels: options.state.level,
    config: options.config,
    generalized: options.generalized,
    grPrimary: options.state.grPrimary,
  });
  const state = cloneState(options.state);
  state.lastPool = plan.pool;
  state.lastShares = plan.shares;
  state.lastTurnAllocation = { ...state.allocation };
  state.treasury += plan.refunded;
  if (plan.pool <= 0) {
    return { state, spent: 0, refunded: 0, events: [] };
  }
  for (const field of FIELDS) {
    if (state.level[field] >= options.config.maxLevel) continue;
    state.progress[field] += plan.shares[field];
  }
  const events: ResearchEvent[] = [];
  let gained = true;
  while (gained) {
    gained = false;
    for (const field of FIELDS) {
      if (state.level[field] >= options.config.maxLevel) continue;
      const nextLevel = state.level[field] + 1;
      const cost = levelCost({
        costs: options.costs,
        config: options.config,
        nextLevel,
        totalLevels: sumLevels(state.level),
        factor: options.factors[field],
        slowTech: options.slowTech,
      });
      if (state.progress[field] < cost) continue;
      state.progress[field] -= cost;
      state.level[field] = nextLevel;
      events.push({ type: "level", field, level: nextLevel });
      gained = true;
    }
  }
  if (options.parts) {
    const after = unlockedIds(options.parts, state.level, options.prt, options.config);
    for (const part of options.parts) {
      if (before.has(part.id) || !after.has(part.id)) continue;
      if (!partIsResearchable(part, options.config)) continue;
      events.push({ type: "unlock", partId: part.id, name: part.name });
    }
  }
  return { state, spent: plan.pool - plan.refunded, refunded: plan.refunded, events };
}

function unlockedIds(
  parts: readonly Pick<TechPart, "id" | "techLevel" | "techByPRT" | "constituents">[],
  levels: Record<Field, number>,
  prt: string,
  config: ResearchConfig,
): Set<string> {
  const ids = new Set<string>();
  const byId = new Map(parts.map((part) => [part.id, part]));
  for (const part of parts) {
    const required = requirementLevels(part, (id) => byId.get(id), prt);
    const met = FIELDS.every((field) => levels[field] >= required[field] && required[field] <= config.maxLevel);
    if (met) ids.add(part.id);
  }
  return ids;
}

function partIsResearchable(
  part: Pick<TechPart, "mtOnly" | "acquisition">,
  config: ResearchConfig,
): boolean {
  if (part.mtOnly) return false;
  if (config.mysteryTraderOnly && part.acquisition === "mysteryTrader") return false;
  return true;
}

function cloneState(state: ResearchState): ResearchState {
  return {
    level: { ...state.level },
    progress: { ...state.progress },
    budgetPct: state.budgetPct,
    allocation: { ...state.allocation },
    locks: { ...state.locks },
    grPrimary: state.grPrimary,
    lastPool: state.lastPool,
    lastShares: { ...state.lastShares },
    lastTurnAllocation: { ...state.lastTurnAllocation },
    treasury: state.treasury,
  };
}

function emptyLocks(): Record<Field, boolean> {
  return {
    energy: false,
    weapons: false,
    propulsion: false,
    construction: false,
    electronics: false,
    biotechnology: false,
    miniaturization: false,
    planetary: false,
  };
}
