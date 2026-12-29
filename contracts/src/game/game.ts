import type { SizeName } from "../index.js";

export type GameStatus = "setup" | "active" | "finished";

export type GameSummary = {
  id: string;
  name: string;
  status: GameStatus;
  year: number;
  size: SizeName;
  humans: number;
  ais: number;
  createdAt: string;
  lastOpenedAt: string | null;
};
