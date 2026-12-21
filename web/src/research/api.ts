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
  costRate: "cheap" | "normal" | "expensive";
  costNote: string | null;
  lastShare: number;
  estTurns: string;
  unlocks: { id: string; name: string; image: string; level: number }[];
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

export function researchBase(gameId?: string): string {
  return gameId ? `/api/games/${encodeURIComponent(gameId)}/research` : "/api/research";
}

export async function fetchResearchState(gameId?: string): Promise<ResearchStateDoc> {
  return readResearch(await fetch(gameId ? researchBase(gameId) : "/api/research/state"));
}

export async function saveAllocation(body: AllocationDraft, gameId?: string): Promise<ResearchStateDoc> {
  return readResearch(
    await fetch(gameId ? researchBase(gameId) : "/api/research/allocation", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

export type TreePart = {
  id: string;
  name: string;
  category: string;
  group: string;
  description: string;
  available: boolean;
  reason: string | null;
  state: "researched" | "soon" | "locked" | "special";
  researchable: boolean;
  required: Record<string, number>;
  missing: Record<string, number>;
  missingLevels: number;
  combined: boolean;
  planetary: boolean;
  multi: boolean;
  mt: boolean;
  fresh: boolean;
  sortNumber: number;
  image: string;
};

export type TreeDocument = {
  schema: "researchTree";
  levels: Record<string, number>;
  parts: TreePart[];
  notices: string[];
};

export type PartDocument = {
  schema: "researchPart";
  part: TreePart & {
    mass: number;
    cost: { resources: number; ironium: number; boranium: number; germanium: number };
    discounted: { resources: number; ironium: number; boranium: number; germanium: number };
    stats: { label: string; value: string }[];
    hullRules: string[];
    path: {
      resources: number;
      turns: number | null;
      steps: { field: string; label: string; from: number; to: number }[];
    };
  };
};

export async function fetchTree(query: URLSearchParams, gameId?: string): Promise<TreeDocument> {
  return readResearch(await fetch(`${researchBase(gameId)}/tree?${query.toString()}`));
}

export async function fetchPart(id: string, gameId?: string): Promise<PartDocument> {
  return readResearch(await fetch(`${researchBase(gameId)}/parts/${encodeURIComponent(id)}`));
}

export async function focusPart(partId: string, gameId?: string): Promise<ResearchStateDoc> {
  return readResearch(
    await fetch(`${researchBase(gameId)}/focus`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ partId }),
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
