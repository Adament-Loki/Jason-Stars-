import type { GameStatus } from "@jason-stars/contracts";

const STATUS_LABEL: Record<GameStatus, string> = {
  setup: "Setup",
  active: "In progress",
  finished: "Finished",
};

export function gameStatusLabel(status: GameStatus): string {
  return STATUS_LABEL[status];
}
