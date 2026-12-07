import type { BattleEvent, BattleRecord, Tactic } from "./battle.js";

export type FoldedToken = {
  id: number;
  player: number;
  x: number;
  y: number;
  quantity: number;
  quantityDamaged: number;
  damagePct: number;
  shieldPool: number;
  gone: "none" | "destroyed" | "retreated";
  tactic: Tactic;
  designName: string;
  isStarbase: boolean;
};

export type FoldedBattle = {
  round: number;
  tokens: FoldedToken[];
};

/** Replay a record up to an event sequence number. Sequence 0 is the start of the battle. */
export function foldRecord(record: BattleRecord, upToSeq: number): FoldedBattle {
  const tokens = new Map<number, FoldedToken>();
  for (const token of record.tokens) {
    tokens.set(token.id, {
      id: token.id,
      player: token.player,
      x: token.start[0],
      y: token.start[1],
      quantity: token.quantity,
      quantityDamaged: token.quantityDamaged,
      damagePct: 0,
      shieldPool: token.shieldPool,
      gone: "none",
      tactic: token.plan.tactic,
      designName: token.designName,
      isStarbase: token.isStarbase,
    });
  }
  let round = 0;
  for (const entry of record.rounds.log) {
    for (const event of entry.events) {
      if (event.seq > upToSeq) return { round, tokens: [...tokens.values()] };
      round = entry.round;
      applyEvent(tokens, event);
    }
  }
  return { round, tokens: [...tokens.values()] };
}

export function lastSeq(record: BattleRecord): number {
  let seq = 0;
  for (const entry of record.rounds.log) {
    for (const event of entry.events) if (event.seq > seq) seq = event.seq;
  }
  return seq;
}

function applyEvent(tokens: Map<number, FoldedToken>, event: BattleEvent): void {
  if (event.type === "move") {
    const token = tokens.get(event.token);
    if (!token) return;
    token.x = event.to[0];
    token.y = event.to[1];
    return;
  }
  if (event.type === "beam" || event.type === "torpedo") {
    const target = tokens.get(event.target);
    if (!target) return;
    target.quantity = event.targetAfter.quantity;
    target.quantityDamaged = event.targetAfter.quantityDamaged;
    target.damagePct = event.targetAfter.damagePct;
    target.shieldPool = event.targetAfter.shieldPool;
    return;
  }
  if (event.type === "destroyed") {
    const token = tokens.get(event.token);
    if (!token) return;
    token.gone = "destroyed";
    token.quantity = 0;
    return;
  }
  if (event.type === "retreated") {
    const token = tokens.get(event.token);
    if (!token) return;
    token.gone = "retreated";
    return;
  }
  if (event.type === "tacticChange") {
    const token = tokens.get(event.token);
    if (!token) return;
    token.tactic = event.to;
    return;
  }
  if (event.type === "shieldRegen") {
    const token = tokens.get(event.token);
    if (!token) return;
    token.shieldPool += event.amount;
  }
}
