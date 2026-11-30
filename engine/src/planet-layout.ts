import { MIN_PLANET_SEPARATION } from "./layout-rules.js";
import type { Point } from "./point.js";

/**
 * Legal planet positions inside one cluster disk.
 * Slots sit on a hex lattice a millionth of a light year over 4.6, so
 * floating-point subtraction cannot land a neighbor under that gap.
 * The caller picks 1–8 of these slots.
 */
export function planetSlots(centerX: number, centerY: number, radius: number): Point[] {
  const spacing = MIN_PLANET_SEPARATION + 1e-6;
  const rowHeight = (spacing * Math.sqrt(3)) / 2;
  const rowLimit = Math.ceil(radius / rowHeight);
  const colLimit = Math.ceil(radius / spacing);
  const slots: Point[] = [];

  for (let row = -rowLimit; row <= rowLimit; row += 1) {
    const y = centerY + row * rowHeight;
    const xOffset = (Math.abs(row) % 2) * (spacing / 2);
    for (let col = -colLimit; col <= colLimit; col += 1) {
      const x = centerX + xOffset + col * spacing;
      const dx = x - centerX;
      const dy = y - centerY;
      if (dx * dx + dy * dy <= radius * radius) slots.push({ x, y });
    }
  }

  return slots;
}
