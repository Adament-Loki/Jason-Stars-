import type { BattleSetup, GameState } from "@jason-stars/contracts";
import { simulateMany } from "../battle/simulate.js";
import type { RulesBundle } from "./rules.js";
import { catalogFromRegistry } from "./battle-catalog.js";
import { playerByNum } from "./fleets.js";

/**
 * AI battle preview. Only designs the seat owns, or enemy designs whose slots
 * are already in that seat's intel, may be simulated.
 */
export function simulateKnownBattle(
  state: GameState,
  playerNum: number,
  setup: BattleSetup,
  seeds: readonly number[],
  rules: RulesBundle,
): ReturnType<typeof simulateMany> | { ok: false; reason: "unknownDesign" } {
  const player = playerByNum(state, playerNum);
  if (!player) return { ok: false, reason: "unknownDesign" };
  for (const design of setup.designs) {
    if (design.owner === playerNum) continue;
    const known = player.intel.designs[design.id];
    if (!known || known.slots === null) return { ok: false, reason: "unknownDesign" };
  }
  return simulateMany(setup, seeds, undefined, catalogFromRegistry(rules.registry));
}
