import {
  PERSONA_AXES,
  PERSONA_PRESETS,
  type AiPersona,
  type Field8,
  type PersonaPreset,
} from "@jason-stars/contracts";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRng, hash32 } from "../rng.js";
import type { AiGoal, PersonaTables, StrategicPlan, WeightTable } from "../types.js";

const TABLES = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../config/personas.json"), "utf8")) as Record<PersonaPreset, PersonaTables>;

export function personaFromName(name: string): PersonaTables {
  const key = name.trim().toLowerCase();
  const table = TABLES[key as PersonaPreset];
  if (!table) throw new Error(`Unknown persona ${name}`);
  return cloneTables(table);
}

export function resolveRandomPreset(gameSeed: number, seat: number): PersonaPreset {
  const rng = createRng(hash32(`${gameSeed}:persona:${seat}`));
  const index = Math.floor(rng() * PERSONA_PRESETS.length);
  return PERSONA_PRESETS[index] ?? "balanced";
}

export function resolveSeatPersona(persona: AiPersona, gameSeed: number, seat: number): AiPersona {
  if (persona.choice !== "random") {
    if (persona.choice === "custom") return { ...persona, axes: { ...persona.axes } };
    return {
      choice: persona.choice,
      axes: { ...PERSONA_AXES[persona.choice] },
      ...(persona.researchFieldWeights ? { researchFieldWeights: { ...persona.researchFieldWeights } } : {}),
    };
  }
  const preset = persona.resolvedPreset ?? resolveRandomPreset(gameSeed, seat);
  return {
    choice: "random",
    resolvedPreset: preset,
    axes: { ...PERSONA_AXES[preset] },
    ...(persona.researchFieldWeights ? { researchFieldWeights: { ...persona.researchFieldWeights } } : {}),
  };
}

export function buildPlan(persona: AiPersona, gameSeed: number, seat: number, goals: readonly AiGoal[] = []): StrategicPlan {
  const resolved = resolveSeatPersona(persona, gameSeed, seat);
  const matched = resolved.choice === "custom" ? presetMatchingAxes(resolved.axes) : null;
  const preset = matched ?? presetOf(resolved);
  let tables = resolved.choice === "custom" && !matched ? blendCustom(resolved) : cloneTables(TABLES[preset]);
  if (resolved.researchFieldWeights) {
    for (const [field, weight] of Object.entries(resolved.researchFieldWeights)) {
      if (typeof weight === "number") tables.research[field] = round3((tables.research[field] ?? 1) * weight);
    }
  }
  tables = applyGoals(tables, goals);
  return {
    ...tables,
    preset,
    phase: "early_expansion",
    budgetPct: tables.objective.research && tables.objective.research >= 1.5 ? 25 : 15,
  };
}

function presetMatchingAxes(axes: AiPersona["axes"]): PersonaPreset | null {
  for (const preset of PERSONA_PRESETS) {
    const want = PERSONA_AXES[preset];
    if (want.research === axes.research && want.expansion === axes.expansion && want.aggression === axes.aggression) return preset;
  }
  return null;
}

export function presetOf(persona: AiPersona): PersonaPreset {
  if (persona.choice === "random") return persona.resolvedPreset ?? "balanced";
  if (persona.choice === "custom") return "balanced";
  return persona.choice;
}

function blendCustom(persona: AiPersona): PersonaTables {
  let tables = cloneTables(TABLES.balanced);
  tables = blendPole(tables, TABLES.technologist, (persona.axes.research - 50) / 50);
  tables = blendPole(tables, TABLES.expansionist, (persona.axes.expansion - 50) / 50);
  tables = blendPole(tables, TABLES.militarist, (persona.axes.aggression - 50) / 50);
  return tables;
}

function blendPole(base: PersonaTables, pole: PersonaTables, raw: number): PersonaTables {
  const t = Math.max(-1, Math.min(1, raw));
  if (t === 0) return base;
  return {
    name: "Custom",
    objective: blendWeights(base.objective, pole.objective, TABLES.balanced.objective, t),
    research: blendWeights(base.research, pole.research, TABLES.balanced.research, t),
    mission: blendWeights(base.mission, pole.mission, TABLES.balanced.mission, t),
    planet: blendWeights(base.planet, pole.planet, TABLES.balanced.planet, t),
    risk: round3(blendScalar(base.risk, pole.risk, TABLES.balanced.risk, t)),
    minHab: Math.round(blendScalar(base.minHab, pole.minHab, TABLES.balanced.minHab, t)),
    scout: round3(blendScalar(base.scout, pole.scout, TABLES.balanced.scout, t)),
    defenseRadius: round3(blendScalar(base.defenseRadius, pole.defenseRadius, TABLES.balanced.defenseRadius, t)),
    attackRatio: round3(blendScalar(base.attackRatio, pole.attackRatio, TABLES.balanced.attackRatio, t)),
    selectivity: round3(blendScalar(base.selectivity, pole.selectivity, TABLES.balanced.selectivity, t)),
  };
}

function blendWeights(current: WeightTable, pole: WeightTable, balanced: WeightTable, t: number): WeightTable {
  const next: WeightTable = {};
  for (const key of Object.keys(balanced)) {
    const bal = balanced[key] ?? 1;
    const poleValue = pole[key] ?? bal;
    const start = current[key] ?? bal;
    const ratio = bal === 0 ? 1 : poleValue / bal;
    next[key] = round3(start * ratio ** t);
  }
  return next;
}

function blendScalar(current: number, pole: number, balanced: number, t: number): number {
  const ratio = balanced === 0 ? 1 : pole / balanced;
  return current * ratio ** t;
}

function applyGoals(tables: PersonaTables, goals: readonly AiGoal[]): PersonaTables {
  const next = cloneTables(tables);
  for (const goal of goals) {
    if (goal.kind === "reachTech" && goal.field) {
      next.research[goal.field] = round3((next.research[goal.field] ?? 1) * (1 + goal.priority));
      next.objective.research = round3((next.objective.research ?? 1) * (1 + goal.priority * 0.25));
    }
    if (goal.kind === "ownPlanets") {
      next.objective.expand = round3((next.objective.expand ?? 1) * (1 + goal.priority * 0.4));
      next.mission.colonize = round3((next.mission.colonize ?? 1) * (1 + goal.priority * 0.4));
    }
  }
  return next;
}

function cloneTables(table: PersonaTables): PersonaTables {
  return {
    name: table.name,
    objective: { ...table.objective },
    research: { ...table.research },
    mission: { ...table.mission },
    planet: { ...table.planet },
    risk: table.risk,
    minHab: table.minHab,
    scout: table.scout,
    defenseRadius: table.defenseRadius,
    attackRatio: table.attackRatio,
    selectivity: table.selectivity,
  };
}

export function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function researchWeight(plan: StrategicPlan, field: Field8): number {
  return plan.research[field] ?? 1;
}
