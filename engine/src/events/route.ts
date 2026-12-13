import type { Hazard, WormholePair } from "@jason-stars/contracts";
import { boardDistance } from "../board.js";
import { hazardContains, segmentLengthInside } from "./hazards.js";
import type { MapPoint } from "./map.js";

const EFFECT: Record<Hazard["kind"], string> = {
  asteroidField: "Damages ships that cross it above safe warp.",
  ionicNebula: "Halves shields and makes cloaked ships easier to see.",
  methaneCloud: "Torpedoes cannot fire.",
};

export function hazardEffectsAt(point: MapPoint, hazards: readonly Hazard[], edge: number): { id: string; kind: Hazard["kind"]; effect: string }[] {
  return hazards
    .filter((hazard) => hazardContains(hazard, point, edge))
    .map((hazard) => ({ id: hazard.id, kind: hazard.kind, effect: EFFECT[hazard.kind] }));
}

/** Expected asteroid hits along a straight crossing. This is the mean, not a roll. */
export function estimateHazardRisk(input: {
  from: MapPoint;
  to: MapPoint;
  warp: number;
  edge: number;
  hazards: readonly Hazard[];
  safeWarp: number;
  perLyChance: number;
  perHitDamage: number;
  damageFactor: number;
}): { expectedHits: number; expectedDamage: number } {
  if (input.warp <= input.safeWarp) return { expectedHits: 0, expectedDamage: 0 };
  let expectedHits = 0;
  for (const hazard of input.hazards) {
    if (hazard.kind !== "asteroidField") continue;
    expectedHits += segmentLengthInside(input.from, input.to, hazard, input.edge) * input.perLyChance;
  }
  return { expectedHits, expectedDamage: expectedHits * input.perHitDamage * input.damageFactor };
}

/** A wormhole is a shortcut when either mouth order is shorter than the direct trip. */
export function wormholeShortcut(
  from: MapPoint,
  to: MapPoint,
  pairs: readonly WormholePair[],
  edge: number,
): { id: string; distance: number } | null {
  const direct = boardDistance(from.x, from.y, to.x, to.y, edge, edge);
  let best: { id: string; distance: number } | null = null;
  for (const pair of pairs) {
    const viaA = boardDistance(from.x, from.y, pair.a.x, pair.a.y, edge, edge) + boardDistance(pair.b.x, pair.b.y, to.x, to.y, edge, edge);
    const viaB = boardDistance(from.x, from.y, pair.b.x, pair.b.y, edge, edge) + boardDistance(pair.a.x, pair.a.y, to.x, to.y, edge, edge);
    const distance = Math.min(viaA, viaB);
    if (distance < direct && (best === null || distance < best.distance)) best = { id: pair.id, distance };
  }
  return best;
}
