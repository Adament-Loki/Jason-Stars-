import type { DesignSpec, GameEvent, GameState, PlayerState } from "@jason-stars/contracts";
import type { RulesBundle } from "./rules.js";

export type PendingMessage = { from: number; to: number | "all"; text: string };

export type ColonistDrop = {
  planetId: string;
  attacker: number;
  colonists: number;
  fleetId: string;
  colonize: boolean;
};

export type TurnContext = {
  state: GameState;
  rules: RulesBundle;
  events: GameEvent[];
  researchPool: Map<number, number>;
  messages: PendingMessage[];
  specs: Map<string, DesignSpec>;
  drops: ColonistDrop[];
};

export function emit(ctx: TurnContext, type: string, audience: number[] | "all", payload: Record<string, unknown>): void {
  ctx.events.push({
    seq: ctx.events.length + 1,
    year: ctx.state.year,
    type,
    audience,
    payload,
  });
}

export function playerOf(ctx: TurnContext, num: number): PlayerState | undefined {
  return ctx.state.players.find((player) => player.num === num);
}

export function cloneState(state: GameState): GameState {
  return JSON.parse(JSON.stringify(state)) as GameState;
}
