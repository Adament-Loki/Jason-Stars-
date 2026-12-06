import { formatWeight, normalizedGrWeights, planResearchSpend } from "./allocate.js";
import { requirementLevels } from "./combined.js";
import { levelCost, researchPool, sumLevels } from "./costs.js";
import { FIELD_LABEL, FIELDS, type Field } from "./fields.js";
import type { TechRegistry } from "./library.js";
import type { ResearchProfile } from "./profile.js";
import type { ResearchState } from "./turn.js";

export type ResearchFieldView = {
  field: Field;
  label: string;
  level: number;
  maxLevel: number;
  progress: number;
  nextCost: number | null;
  allocation: number;
  locked: boolean;
  lockReason: string | null;
  weightLabel: string | null;
  lastShare: number;
  estTurns: string;
  unlocks: { id: string; name: string; image: string }[];
};

export type ResearchView = {
  schema: "researchState";
  resourcesPerTurn: number;
  treasury: number;
  budgetPct: number;
  pool: number;
  projectedShares: Record<Field, number>;
  generalized: boolean;
  grPrimary: Field;
  primaryLabel: string | null;
  otherLabel: string | null;
  prt: string;
  lrts: string[];
  name: string;
  fields: ResearchFieldView[];
  totalAllocation: number;
  lastTurnAllocation: Record<Field, number>;
  notices: readonly string[];
};

export function researchView(options: {
  registry: TechRegistry;
  state: ResearchState;
  profile: ResearchProfile;
  resourcesPerTurn: number;
  notices?: readonly string[];
}): ResearchView {
  const { registry, state, profile } = options;
  const config = registry.config;
  const weights = profile.generalized ? normalizedGrWeights(config, state.grPrimary) : null;
  const plan = planResearchSpend({
    resources: options.resourcesPerTurn,
    budgetPct: state.budgetPct,
    allocation: state.allocation,
    levels: state.level,
    config,
    generalized: profile.generalized,
    grPrimary: state.grPrimary,
  });
  const fields = FIELDS.map((field) => {
    const level = state.level[field];
    const nextCost =
      level >= config.maxLevel
        ? null
        : levelCost({
            costs: registry.costs,
            config,
            nextLevel: level + 1,
            totalLevels: sumLevels(state.level),
            factor: profile.factors[field],
            slowTech: profile.slowTech,
          });
    const weight = weights ? weights[field] : null;
    const locked = profile.generalized ? true : state.locks[field];
    const lockReason = profile.generalized
      ? field === state.grPrimary
        ? `Generalized Research primary: ${formatWeight(weight ?? 0)}`
        : `Generalized Research: ${formatWeight(weight ?? 0)} fixed`
      : null;
    return {
      field,
      label: FIELD_LABEL[field],
      level,
      maxLevel: config.maxLevel,
      progress: state.progress[field],
      nextCost,
      allocation: state.allocation[field],
      locked,
      lockReason,
      weightLabel: weight === null ? null : formatWeight(weight),
      lastShare: state.lastShares[field],
      estTurns: estimate(nextCost, state.progress[field], state.lastShares[field], state.lastPool),
      unlocks: unlocksAt(registry, field, level + 1, profile.prt),
    };
  });
  return {
    schema: "researchState",
    resourcesPerTurn: options.resourcesPerTurn,
    treasury: state.treasury,
    budgetPct: state.budgetPct,
    pool: researchPool(options.resourcesPerTurn, state.budgetPct),
    projectedShares: plan.shares,
    generalized: profile.generalized,
    grPrimary: state.grPrimary,
    primaryLabel: weights ? formatWeight(weights[state.grPrimary]) : null,
    otherLabel: weights ? formatWeight(weights[FIELDS.find((field) => field !== state.grPrimary) ?? "energy"]) : null,
    prt: profile.prt,
    lrts: profile.lrts,
    name: profile.name,
    fields,
    totalAllocation: profile.generalized ? 100 : FIELDS.reduce((sum, field) => sum + state.allocation[field], 0),
    lastTurnAllocation: state.lastTurnAllocation,
    notices: options.notices ?? [],
  };
}

function estimate(cost: number | null, progress: number, share: number, lastPool: number): string {
  if (cost === null) return "-";
  if (lastPool <= 0 || share <= 0) return "-";
  const need = Math.max(0, cost - progress);
  if (need === 0) return "0";
  return String(Math.ceil(need / share));
}

function unlocksAt(registry: TechRegistry, field: Field, level: number, prt: string): { id: string; name: string; image: string }[] {
  if (level <= 0 || level > registry.config.maxLevel) return [];
  const found: { id: string; name: string; image: string }[] = [];
  for (const part of registry.parts.values()) {
    if (requirementLevels(part, (id) => registry.parts.get(id), prt)[field] !== level) continue;
    found.push({ id: part.id, name: part.name, image: part.image });
  }
  found.sort((a, b) => a.name.localeCompare(b.name));
  return found.slice(0, 4);
}
