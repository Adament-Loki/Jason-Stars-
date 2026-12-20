import type { RaceSnapshot } from "@jason-stars/contracts";

/** Unlocked locked-race snapshots stay in memory for this page session only. */
const snapshots = new Map<string, RaceSnapshot>();

export function rememberRace(seatId: string, snapshot: RaceSnapshot): void {
  snapshots.set(seatId, snapshot);
}

export function recalledRace(seatId: string): RaceSnapshot | undefined {
  return snapshots.get(seatId);
}

export function forgetRace(seatId: string): void {
  snapshots.delete(seatId);
}
