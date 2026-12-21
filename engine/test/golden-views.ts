import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { GameEvent, GameState } from "@jason-stars/contracts";
import { projectView } from "../src/game/index.js";
import type { RulesBundle } from "../src/game/rules.js";

export function writeViews(
  dir: string,
  state: GameState,
  events: readonly GameEvent[],
  rules: RulesBundle,
  writeOrCheck: (path: string, value: unknown) => void,
): void {
  const views = join(dir, "expected-views");
  mkdirSync(views, { recursive: true });
  for (const player of [...state.players].sort((left, right) => left.num - right.num)) {
    writeOrCheck(join(views, `${player.num}.json`), projectView(state, player.num, rules, { events }));
  }
}
