import type { SeatAi } from "./ai.js";

export type SeatKind = "human" | "ai";

export type RaceSource =
  | { kind: "library"; raceId: string }
  | { kind: "file"; fileName: string }
  | { kind: "builtin"; prt: string }
  | { kind: "new" };

export type RaceMeta = {
  name: string;
  plural: string;
  portrait: number;
  sigil: number;
  handicapPoints: number;
  prt: string;
};

/** Frozen plaintext race stored with the seat. GL4 re-checks it with the engine validator. */
export type RaceSnapshot = Record<string, unknown>;

export type Seat = {
  num: number;
  kind: SeatKind;
  ai: SeatAi | null;
  raceSnapshot: RaceSnapshot;
  raceMeta: RaceMeta;
  raceSource: RaceSource;
  team: string | null;
  alliance: string | null;
  color: string;
};

export const TEAM_LABELS = ["A", "B", "C", "D", "E", "F", "G", "H"] as const;
export const ALLIANCE_LABELS = ["1", "2", "3", "4", "5", "6", "7", "8"] as const;
