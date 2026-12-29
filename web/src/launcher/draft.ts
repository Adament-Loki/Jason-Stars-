import {
  DENSITIES,
  PLAYER_POSITIONS,
  SEED_MAX,
  defaultRandomEvents,
  type Density,
  type PersonaChoice,
  type PlayerPositions,
  type RaceMeta,
  type RaceSnapshot,
  type RaceSource,
  type RandomEventSettings,
  type Size,
  type SizeName,
  type VictoryConditions,
} from "@jason-stars/contracts";

export const DRAFT_KEY = "jason-stars.new-game";
export const NAME_MAX = 40;
export const DEFAULT_PLAYERS = 4;
export const DEFAULT_SEED = 1;

/** Small-map cluster range. Other sizes scale by area, matching the generator. */
const SMALL_EDGE = 1000;
const SMALL_CLUSTER_MIN = 150;
const SMALL_CLUSTER_MAX = 300;

const DENSITY_FACTORS: Record<Density, number> = {
  sparse: 0.6,
  normal: 1,
  dense: 1.35,
  packed: 1.7,
};

const SIZE_LABELS: Record<SizeName, string> = {
  small: "Small",
  medium: "Medium",
  large: "Large",
  huge: "Huge",
};

const NAME_LEFT = ["Silent", "Outer", "Broken", "Hidden", "Far", "Lost", "Bright", "Iron", "Quiet", "Amber"] as const;
const NAME_RIGHT = ["Reach", "Expanse", "March", "Drift", "Crown", "Veil", "Rim", "Span", "Haven", "Wake"] as const;

/** Known catalog used when GET /api/sizes is slow or fails. */
export const FALLBACK_SIZES: Size[] = [
  { name: "small", x: 1000, y: 1000, wrapX: true, wrapY: true, maxPlayers: 10 },
  { name: "medium", x: 1500, y: 1500, wrapX: true, wrapY: true, maxPlayers: 16 },
  { name: "large", x: 2000, y: 2000, wrapX: true, wrapY: true, maxPlayers: 24 },
  { name: "huge", x: 2500, y: 2500, wrapX: true, wrapY: true, maxPlayers: 30 },
];

export type DraftRace = {
  source: RaceSource;
  meta: RaceMeta;
  locked: boolean;
  snapshot: RaceSnapshot | null;
};

export type DraftSeat = {
  id: string;
  kind: "human" | "ai";
  persona: PersonaChoice;
  race: DraftRace | null;
  team: string | null;
  alliance: string | null;
  color: string;
};

export type NewGameDraft = {
  name: string;
  size: SizeName;
  density: Density;
  playerPositions: PlayerPositions;
  players: number;
  seed: number;
  publicPlayerScores: boolean;
  computerAlliances: boolean;
  slowTech: boolean;
  accelerated: boolean;
  maxMinerals: boolean;
  randomEvents: RandomEventSettings;
  seats: DraftSeat[];
  victory: VictoryConditions | null;
};

export type DraftAction =
  | { type: "replace"; draft: NewGameDraft }
  | { type: "patch"; patch: Partial<NewGameDraft> };

export function randomSeed(): number {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return bytes[0] ?? 0;
}

export function randomGameName(): string {
  return `${pick(NAME_LEFT)} ${pick(NAME_RIGHT)}`;
}

export function defaultDraft(): NewGameDraft {
  return {
    name: "New game",
    size: "small",
    density: "normal",
    playerPositions: "moderate",
    players: DEFAULT_PLAYERS,
    seed: DEFAULT_SEED,
    publicPlayerScores: false,
    computerAlliances: false,
    slowTech: false,
    accelerated: false,
    maxMinerals: false,
    randomEvents: defaultRandomEvents(),
    seats: [],
    victory: null,
  };
}

export function freshDraft(): NewGameDraft {
  return { ...defaultDraft(), name: randomGameName(), seed: randomSeed() };
}

export function reduceDraft(draft: NewGameDraft, action: DraftAction): NewGameDraft {
  if (action.type === "replace") return action.draft;
  return { ...draft, ...action.patch };
}

export function draftProblems(draft: NewGameDraft, playerCap: number): string[] {
  const problems: string[] = [];
  const name = draft.name.trim();
  if (name.length < 1 || name.length > NAME_MAX) problems.push("name");
  if (!Number.isInteger(draft.seed) || draft.seed < 0 || draft.seed > SEED_MAX) problems.push("seed");
  if (!Number.isInteger(draft.players) || draft.players < 1 || draft.players > playerCap) problems.push("players");
  if (!(DENSITIES as readonly string[]).includes(draft.density)) problems.push("density");
  if (!(PLAYER_POSITIONS as readonly string[]).includes(draft.playerPositions)) problems.push("playerPositions");
  return problems;
}

export function clusterRangeFor(edge: number, density: Density): { min: number; max: number } {
  const scale = (edge / SMALL_EDGE) ** 2;
  const factor = DENSITY_FACTORS[density];
  return {
    min: Math.round(Math.round(SMALL_CLUSTER_MIN * scale) * factor),
    max: Math.round(Math.round(SMALL_CLUSTER_MAX * scale) * factor),
  };
}

export function universeSummary(size: SizeName, edge: number, maxPlayers: number, density: Density): string {
  const range = clusterRangeFor(edge, density);
  return `${SIZE_LABELS[size]}, ${edge.toLocaleString("en-US")} ly, about ${range.min.toLocaleString("en-US")}–${range.max.toLocaleString("en-US")} star clusters, up to ${maxPlayers} players`;
}

export function loadDraft(storage: Pick<Storage, "getItem"> = sessionStorage): NewGameDraft {
  const raw = storage.getItem(DRAFT_KEY);
  if (!raw) return freshDraft();
  try {
    const parsed = JSON.parse(raw) as Partial<NewGameDraft>;
    return {
      ...defaultDraft(),
      ...parsed,
      randomEvents: parsed.randomEvents ?? defaultRandomEvents(),
      seats: Array.isArray(parsed.seats) ? parsed.seats : [],
      victory: parsed.victory ?? null,
    };
  } catch {
    return freshDraft();
  }
}

export function clearDraft(storage: Pick<Storage, "removeItem"> = sessionStorage): void {
  storage.removeItem(DRAFT_KEY);
}

export function saveDraft(draft: NewGameDraft, storage: Pick<Storage, "setItem"> = sessionStorage): void {
  const seats = draft.seats.map((seat) => (
    seat.race?.locked ? { ...seat, race: { ...seat.race, snapshot: null } } : seat
  ));
  storage.setItem(DRAFT_KEY, JSON.stringify({ ...draft, seats }));
}

function pick<T>(items: readonly T[]): T {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return items[(bytes[0] ?? 0) % items.length] ?? items[0]!;
}
