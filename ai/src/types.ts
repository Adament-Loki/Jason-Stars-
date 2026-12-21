import type {
  AiPersona,
  Field8,
  GameEvent,
  OrderOp,
  PersonaPreset,
  PlayerView,
  TurnOrders,
} from "@jason-stars/contracts";
import type { RulesBundle } from "@jason-stars/engine/game/client";

export type AiMemory = {
  claimed: string[];
  jobs: Record<string, string>;
  goals?: AiGoal[];
  traces?: string[];
};

export type AiGoal = {
  kind: "reachTech" | "ownPlanets";
  field?: Field8;
  level?: number;
  planets?: number;
  priority: number;
};

export type PlayInput = {
  view: PlayerView;
  messages: readonly GameEvent[];
  memory: AiMemory;
  persona: AiPersona;
  gameSeed: number;
  size: { x: number; y: number };
  rules: RulesBundle;
  budgetMs?: number;
};

export type PlayResult = {
  orders: TurnOrders;
  memory: AiMemory;
  rejected: number;
  traces: string[];
};

export type WeightTable = Record<string, number>;

export type PersonaTables = {
  name: string;
  objective: WeightTable;
  research: WeightTable;
  mission: WeightTable;
  planet: WeightTable;
  risk: number;
  minHab: number;
  scout: number;
  defenseRadius: number;
  attackRatio: number;
  selectivity: number;
};

export type StrategicPlan = PersonaTables & {
  preset: PersonaPreset;
  phase: string;
  budgetPct: number;
};

export type TurnDraft = {
  ops: OrderOp[];
  claimed: Set<string>;
  jobs: Record<string, string>;
  traces: string[];
};

export const FIELDS8: Field8[] = [
  "energy",
  "weapons",
  "propulsion",
  "construction",
  "electronics",
  "biotechnology",
  "miniaturization",
  "planetary",
];
