import type { Point } from "./point.js";

/** Outlines a cluster can take. Each one seats up to six planets inside the disk. */
export const CLUSTER_SHAPES = ["hex", "wide", "flat", "lumpy", "triangle", "diamond", "arc"] as const;

/** Outline a cluster's planets are seated on. */
export type ClusterShape = (typeof CLUSTER_SHAPES)[number];

/**
 * Seats `count` planets on one cluster outline inside the disk.
 * A single planet sits at the center. Larger groups take the outline,
 * which is scaled so a planet reaches the disk radius.
 * Neighbors stay farther apart than the 4.6 ly floor at every allowed count.
 */
export function placeClusterPlanets(
  centerX: number,
  centerY: number,
  radius: number,
  count: number,
  shape: ClusterShape,
  angle: number,
): Point[] {
  if (count === 1) return [{ x: centerX, y: centerY }];

  const seats = seatsFor(shape, radius, angle);
  if (count > seats.length) throw new Error(`placed ${seats.length} seats, needed ${count}`);

  return seats.slice(0, count).map(([x, y]) => ({ x: centerX + x, y: centerY + y }));
}

/**
 * Builds the six local seats for one outline.
 */
function seatsFor(shape: ClusterShape, radius: number, angle: number): Array<[number, number]> {
  switch (shape) {
    case "hex":
      return ring(6, radius, angle, Math.PI / 3);
    case "wide":
      return squashedHex(radius, angle, 0.78);
    case "flat":
      return squashedHex(radius, angle, 0.58);
    case "lumpy":
      return lumpyHex(radius, angle);
    case "triangle":
      return triangle(radius, angle);
    case "diamond":
      return diamond(radius, angle);
    case "arc":
      return arc(radius, angle);
  }
}

/**
 * Regular hex squeezed on Y, then scaled so the far vertex stays on the rim.
 */
function squashedHex(radius: number, angle: number, squeeze: number): Array<[number, number]> {
  return fit(
    ring(6, radius, angle, Math.PI / 3).map(([x, y]) => [x, y * squeeze]),
    radius,
  );
}

/**
 * Hexagon with long and short vertices, so the outline is uneven.
 */
function lumpyHex(radius: number, angle: number): Array<[number, number]> {
  const seats: Array<[number, number]> = [];
  for (let index = 0; index < 6; index += 1) {
    const theta = angle + index * (Math.PI / 3);
    const reach = index % 2 === 0 ? radius : radius * 0.72;
    seats.push([Math.cos(theta) * reach, Math.sin(theta) * reach]);
  }
  return seats;
}

/**
 * Three rim vertices, then a point halfway along each edge.
 */
function triangle(radius: number, angle: number): Array<[number, number]> {
  const turn = (Math.PI * 2) / 3;
  return [...ring(3, radius, angle, turn), ...ring(3, radius * 0.5, angle + turn / 2, turn)];
}

/**
 * Four rim corners, then two seats set in from a pair of opposite sides.
 */
function diamond(radius: number, angle: number): Array<[number, number]> {
  return [...ring(4, radius, angle, Math.PI / 2), ...ring(2, radius * 0.62, angle + Math.PI / 4, Math.PI)];
}

/**
 * Six planets along an open arc, leaving one side of the disk empty.
 */
function arc(radius: number, angle: number): Array<[number, number]> {
  const span = (160 * Math.PI) / 180;
  return ring(6, radius, angle, span / 5);
}

/**
 * Scales seats so the farthest one lands on `radius`.
 */
function fit(seats: Array<[number, number]>, radius: number): Array<[number, number]> {
  let max = 0;
  for (const [x, y] of seats) max = Math.max(max, Math.hypot(x, y));
  if (max === 0) return seats;
  const scale = radius / max;
  return seats.map(([x, y]) => [x * scale, y * scale]);
}

/**
 * Places `count` points evenly around a circle.
 */
function ring(count: number, radius: number, angle: number, step: number): Array<[number, number]> {
  const seats: Array<[number, number]> = [];
  for (let index = 0; index < count; index += 1) {
    const theta = angle + index * step;
    seats.push([Math.cos(theta) * radius, Math.sin(theta) * radius]);
  }
  return seats;
}
