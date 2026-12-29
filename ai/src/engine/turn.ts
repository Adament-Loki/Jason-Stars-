import type { TurnOrders } from "@jason-stars/contracts";
import { planTurn } from "../pipeline.js";
import type { AiMemory, PlayInput, PlayResult } from "../types.js";

export function emptyMemory(): AiMemory {
  return { claimed: [], jobs: {} };
}

export function readMemory(raw: unknown): AiMemory {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return emptyMemory();
  const source = raw as Partial<AiMemory>;
  return {
    claimed: Array.isArray(source.claimed) ? source.claimed.filter((item) => typeof item === "string") : [],
    jobs: source.jobs && typeof source.jobs === "object" ? { ...source.jobs } : {},
    ...(Array.isArray(source.goals) ? { goals: source.goals } : {}),
    ...(Array.isArray(source.traces) ? { traces: source.traces.filter((item) => typeof item === "string").slice(-20) } : {}),
  };
}

export function playTurn(input: PlayInput): PlayResult {
  const planned = planTurn(input);
  const orders: TurnOrders = {
    schema: "turnOrders",
    schemaVersion: 1,
    gameId: input.view.gameId,
    year: input.view.year,
    playerNum: input.view.me.num,
    expectedStateVersion: input.view.stateVersion,
    ops: planned.draft.ops,
    submitted: true,
  };
  return { orders, memory: planned.memory, rejected: 0, traces: planned.memory.traces ?? [] };
}
