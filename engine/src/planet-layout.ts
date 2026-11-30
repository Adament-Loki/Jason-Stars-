import type { Point } from "./point.js";

/** Outline a cluster's planets are seated on. */
export type ClusterShape = "hex" | "star";

/**
 * Seats `count` planets on a hexagon or a five-point star inside one cluster disk.
 * A single planet sits at the center. Larger groups take the outline first, so
 * the cluster reads as that shape, then the center, then points halfway out.
 * The outline uses the disk radius, so neighbors stay farther apart than the
 * 4.6 ly floor whenever the disk has room.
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

  const seats = shape === "hex" ? hexSeats(radius, angle) : starSeats(radius, angle);
  if (count > seats.length) throw new Error(`placed ${seats.length} seats, needed ${count}`);

  return seats.slice(0, count).map(([x, y]) => ({ x: centerX + x, y: centerY + y }));
}

/**
 * Six rim vertices, the center, then one seat halfway out between two vertices.
 */
function hexSeats(radius: number, angle: number): Array<[number, number]> {
  return [...ring(6, radius, angle, Math.PI / 3), [0, 0], ...ring(1, radius * 0.5, angle + Math.PI / 6, 0)];
}

/**
 * Five tips, the center, then two seats halfway out between tips.
 */
function starSeats(radius: number, angle: number): Array<[number, number]> {
  const turn = (Math.PI * 2) / 5;
  return [...ring(5, radius, angle, turn), [0, 0], ...ring(2, radius * 0.5, angle + turn / 2, turn)];
}

/**
 * Places `count` points evenly around a circle.
 */
function ring(
  count: number,
  radius: number,
  angle: number,
  step: number,
): Array<[number, number]> {
  const seats: Array<[number, number]> = [];
  for (let index = 0; index < count; index += 1) {
    const theta = angle + index * step;
    seats.push([Math.cos(theta) * radius, Math.sin(theta) * radius]);
  }
  return seats;
}
