import type { Point } from "@jason-stars/contracts";

/**
 * craig-stars battleStartingPositions, squares on the 10×10 board.
 * Copyright (c) 2022 sirgwain, MIT.
 */
const STARS_ANCHORS: readonly (readonly Point[])[] = [
  [[4, 4]],
  [[1, 4], [8, 5]],
  [[4, 1], [8, 8], [1, 8]],
  [[1, 1], [8, 8], [1, 8], [8, 1]],
  [[4, 1], [6, 8], [1, 4], [8, 4], [2, 8]],
  [[1, 4], [8, 5], [2, 8], [7, 1], [6, 8], [3, 1]],
  [[1, 1], [1, 5], [2, 8], [6, 8], [8, 6], [8, 2], [5, 1]],
  [[1, 3], [1, 6], [3, 8], [6, 8], [8, 6], [8, 3], [6, 1], [3, 1]],
  [[1, 3], [8, 6], [3, 8], [6, 1], [1, 6], [8, 3], [6, 8], [3, 1], [4, 4]],
  [[2, 1], [5, 1], [8, 1], [1, 4], [8, 4], [4, 5], [1, 7], [8, 7], [3, 8], [6, 8]],
  [[1, 3], [8, 6], [3, 8], [6, 1], [1, 6], [8, 3], [6, 8], [3, 1], [3, 4], [6, 3], [6, 6]],
  [[1, 4], [8, 5], [2, 8], [7, 1], [6, 8], [3, 1], [1, 6], [8, 3], [1, 2], [4, 8], [5, 1], [8, 7]],
  [[1, 1], [1, 3], [1, 5], [1, 7], [3, 1], [5, 1], [7, 1], [8, 3], [8, 5], [3, 8], [5, 8], [7, 8], [4, 4]],
  [[1, 1], [1, 3], [1, 5], [1, 7], [2, 8], [4, 8], [6, 8], [8, 8], [8, 6], [8, 4], [8, 2], [7, 1], [5, 1], [3, 1]],
  [
    [1, 1], [1, 3], [1, 5], [1, 7], [2, 8], [4, 8], [6, 8], [8, 8], [8, 6], [8, 4], [8, 2], [7, 1], [5, 1], [3, 1],
    [4, 4],
  ],
  [
    [1, 1], [1, 3], [1, 5], [1, 7], [2, 8], [4, 8], [6, 8], [8, 8], [8, 6], [8, 4], [8, 2], [7, 1], [5, 1], [3, 1],
    [3, 3], [6, 6],
  ],
];

function scaleCoord(value: number): number {
  return value <= 4 ? value * 2 : value * 2 + 1;
}

/** Anchors for `count` players. The 20×20 board scales the Stars! table; 10×10 keeps it. */
export function anchorsFor(count: number, width: number, height: number): Point[] {
  const players = Math.max(1, count);
  if (width <= 10 && height <= 10) {
    const row = STARS_ANCHORS[Math.min(players, 16) - 1] ?? STARS_ANCHORS[0]!;
    return Array.from({ length: players }, (_, index) => {
      const point = row[index % row.length] ?? row[0]!;
      return [point[0], point[1]];
    });
  }
  if (players <= 16) {
    const row = STARS_ANCHORS[players - 1] ?? STARS_ANCHORS[0]!;
    return row.map((point) => [scaleCoord(point[0]), scaleCoord(point[1])]);
  }
  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;
  const radius = 8;
  return Array.from({ length: players }, (_, index) => {
    const angle = Math.PI + (index * 2 * Math.PI) / players;
    const x = Math.round(cx + radius * Math.cos(angle));
    const y = Math.round(cy + radius * Math.sin(angle));
    return [clamp(x, 0, width - 1), clamp(y, 0, height - 1)] as Point;
  });
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
