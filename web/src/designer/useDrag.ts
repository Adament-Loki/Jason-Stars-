import type { PointerEvent as ReactPointerEvent } from "react";
import { quantityMode, type QuantityMode } from "./edits";

export type DragSource =
  | { kind: "part"; partId: string; name: string; slotType: string | null }
  | { kind: "slot"; index: number; partId: string; name: string; slotType: string | null };

export type DragSession = {
  source: DragSource;
  x: number;
  y: number;
  mode: QuantityMode;
  over: number | null;
  active: boolean;
};

let swallowClick = false;

export function takeSwallowedClick(): boolean {
  const value = swallowClick;
  swallowClick = false;
  return value;
}

export function beginDrag(
  event: ReactPointerEvent<HTMLElement>,
  source: DragSource,
  onUpdate: (session: DragSession | null) => void,
  onDrop: (session: DragSession) => void,
): void {
  if (event.button !== 0) return;
  const pointerId = event.pointerId;
  const originX = event.clientX;
  const originY = event.clientY;
  const touch = event.pointerType === "touch";
  let active = false;
  let timer = 0;

  const sessionAt = (x: number, y: number, shift: boolean, ctrl: boolean, isActive: boolean): DragSession => ({
    source,
    x,
    y,
    mode: quantityMode(shift, ctrl || event.metaKey),
    over: slotAt(x, y),
    active: isActive,
  });

  const move = (pointer: PointerEvent) => {
    if (pointer.pointerId !== pointerId) return;
    const distance = Math.hypot(pointer.clientX - originX, pointer.clientY - originY);
    if (!touch && distance > 4) active = true;
    if (!active) return;
    pointer.preventDefault();
    onUpdate(sessionAt(pointer.clientX, pointer.clientY, pointer.shiftKey, pointer.ctrlKey || pointer.metaKey, true));
  };

  const end = (pointer: PointerEvent) => {
    if (pointer.pointerId !== pointerId) return;
    window.clearTimeout(timer);
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
    if (!active) {
      onUpdate(null);
      return;
    }
    const hit = document.elementFromPoint(pointer.clientX, pointer.clientY);
    if (hit?.closest("button")) swallowClick = true;
    const session = sessionAt(pointer.clientX, pointer.clientY, pointer.shiftKey, pointer.ctrlKey || pointer.metaKey, true);
    onUpdate(null);
    onDrop(session);
  };

  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
  if (touch) {
    timer = window.setTimeout(() => {
      active = true;
      onUpdate(sessionAt(originX, originY, event.shiftKey, event.ctrlKey || event.metaKey, true));
    }, 300);
  }
}

function slotAt(x: number, y: number): number | null {
  const stack = document.elementsFromPoint(x, y);
  for (const element of stack) {
    if (!(element instanceof HTMLElement)) continue;
    if (element.dataset.dragGhost === "true") continue;
    const host = element.closest("[data-slot-index]");
    if (!(host instanceof HTMLElement)) continue;
    const index = Number(host.dataset.slotIndex);
    return Number.isInteger(index) ? index : null;
  }
  return null;
}
