export const CELL = 32;
export const ORIGIN = 4;
export const MIN_BOX = 0.5;

export type Point = { x: number; y: number };
export type Box = { x: number; y: number; w: number; h: number };

export function snapCell(value: number): number {
  return Math.round(value * 4) / 4;
}

export function clampZoom(zoom: number): number {
  return Math.min(2, Math.max(0.5, Math.round(zoom * 4) / 4));
}

export function pointerToCell(
  clientX: number,
  clientY: number,
  canvas: { left: number; top: number },
  pan: Point,
  zoom: number,
): Point {
  const localX = (clientX - canvas.left - pan.x) / zoom;
  const localY = (clientY - canvas.top - pan.y) / zoom;
  return {
    x: snapCell(localX / CELL - ORIGIN),
    y: snapCell(localY / CELL - ORIGIN),
  };
}

export function cellToLayer(x: number, y: number): Point {
  return { x: (x + ORIGIN) * CELL, y: (y + ORIGIN) * CELL };
}

export function resizeBox(box: Box, width: number, height: number): Box {
  return {
    ...box,
    w: Math.max(MIN_BOX, snapCell(width)),
    h: Math.max(MIN_BOX, snapCell(height)),
  };
}

export function alignMove(moving: Point, neighbours: readonly Point[], threshold = 0.15): { point: Point; guideX: number | null; guideY: number | null } {
  let guideX: number | null = null;
  let guideY: number | null = null;
  let x = moving.x;
  let y = moving.y;
  for (const neighbour of neighbours) {
    if (Math.abs(neighbour.x - moving.x) <= threshold) {
      x = neighbour.x;
      guideX = neighbour.x;
    }
    if (Math.abs(neighbour.y - moving.y) <= threshold) {
      y = neighbour.y;
      guideY = neighbour.y;
    }
  }
  return { point: { x: snapCell(x), y: snapCell(y) }, guideX, guideY };
}
