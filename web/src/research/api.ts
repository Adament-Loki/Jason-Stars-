import { ApiError } from "../api";

export type ResearchField = {
  field: string;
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
  unlocks: { id: string; name: string }[];
};

export type ResearchStateDoc = {
  schema: "researchState";
  resourcesPerTurn: number;
  treasury: number;
  budgetPct: number;
  pool: number;
  projectedShares: Record<string, number>;
  generalized: boolean;
  grPrimary: string;
  primaryLabel: string | null;
  otherLabel: string | null;
  prt: string;
  lrts: string[];
  name: string;
  fields: ResearchField[];
  totalAllocation: number;
  lastTurnAllocation: Record<string, number>;
  notices: string[];
};

export type AllocationDraft = {
  budgetPct: number;
  allocation?: Record<string, number>;
  locks?: Record<string, boolean>;
  grPrimary?: string;
};

export async function fetchResearchState(): Promise<ResearchStateDoc> {
  return readResearch(await fetch("/api/research/state"));
}

export async function saveAllocation(body: AllocationDraft): Promise<ResearchStateDoc> {
  return readResearch(
    await fetch("/api/research/allocation", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

export async function applyResearchTurn(): Promise<ResearchStateDoc> {
  return readResearch(await fetch("/api/research/turn", { method: "POST" }));
}

async function readResearch<T>(response: Response): Promise<T> {
  let body: { message?: string } = {};
  try {
    body = (await response.json()) as { message?: string };
  } catch {
    body = {};
  }
  if (!response.ok) {
    throw new ApiError(body.message ?? `The server returned status ${response.status}.`);
  }
  return body as T;
}
