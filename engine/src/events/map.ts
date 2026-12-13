import type { Hazard, WormholePair } from "@jason-stars/contracts";
import { wrapDelta } from "../board.js";

export type MapPoint = { x: number; y: number };

export type MapHazard = {
  id: string;
  kind: Hazard["kind"];
  x: number;
  y: number;
  radius: number;
};

export type MapWormhole = {
  id: string;
  a: MapPoint;
  b: MapPoint;
  stability: WormholePair["stability"];
};

/** What the map is allowed to draw. Expiry stays off this object. Fog hides every overlay. */
export function overlaysFromUniverse(
  universe: { hazards?: readonly Hazard[]; wormholePairs?: readonly WormholePair[] },
  fogOfWar = false,
): { hazards: MapHazard[]; wormholes: MapWormhole[] } {
  if (fogOfWar) return { hazards: [], wormholes: [] };
  return {
    hazards: (universe.hazards ?? []).map((hazard) => ({
      id: hazard.id,
      kind: hazard.kind,
      x: hazard.x,
      y: hazard.y,
      radius: hazard.radius,
    })),
    wormholes: (universe.wormholePairs ?? []).map((pair) => ({
      id: pair.id,
      a: { x: pair.a.x, y: pair.a.y },
      b: { x: pair.b.x, y: pair.b.y },
      stability: pair.stability,
    })),
  };
}

/** Two clipped stubs so a mouth pair that crosses the edge still meets. */
export function wormholeSegments(a: MapPoint, b: MapPoint, edge: number): [MapPoint, MapPoint][] {
  return [
    [a, { x: a.x + wrapDelta(b.x - a.x, edge), y: a.y + wrapDelta(b.y - a.y, edge) }],
    [b, { x: b.x + wrapDelta(a.x - b.x, edge), y: b.y + wrapDelta(a.y - b.y, edge) }],
  ];
}

/** Extra centres so a disc that crosses an edge is drawn on the other side too. */
export function hazardCopies(hazard: MapHazard, edge: number): MapPoint[] {
  const copies: MapPoint[] = [{ x: hazard.x, y: hazard.y }];
  const left = hazard.x - hazard.radius < 0;
  const right = hazard.x + hazard.radius > edge;
  const down = hazard.y - hazard.radius < 0;
  const up = hazard.y + hazard.radius > edge;
  if (left) copies.push({ x: hazard.x + edge, y: hazard.y });
  if (right) copies.push({ x: hazard.x - edge, y: hazard.y });
  if (down) copies.push({ x: hazard.x, y: hazard.y + edge });
  if (up) copies.push({ x: hazard.x, y: hazard.y - edge });
  if (left && down) copies.push({ x: hazard.x + edge, y: hazard.y + edge });
  if (left && up) copies.push({ x: hazard.x + edge, y: hazard.y - edge });
  if (right && down) copies.push({ x: hazard.x - edge, y: hazard.y + edge });
  if (right && up) copies.push({ x: hazard.x - edge, y: hazard.y - edge });
  return copies;
}
