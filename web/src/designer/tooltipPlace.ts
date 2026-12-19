export type Box = { left: number; top: number; right: number; bottom: number };
export type Size = { width: number; height: number };
export type View = { width: number; height: number };

export function placeTooltip(anchor: Box, tip: Size, view: View, gap = 8): { left: number; top: number } {
  let left = anchor.right + gap;
  if (left + tip.width > view.width - 4) left = anchor.left - gap - tip.width;
  if (left + tip.width > view.width - 4) left = Math.max(4, view.width - 4 - tip.width);
  if (left < 4) left = 4;

  let top = anchor.top;
  if (top + tip.height > view.height - 4) top = anchor.bottom - tip.height;
  if (top + tip.height > view.height - 4) top = view.height - 4 - tip.height;
  if (top < 4) top = 4;
  return { left, top };
}
