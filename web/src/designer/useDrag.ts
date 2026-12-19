import type { PointerEvent as ReactPointerEvent } from "react";

export type DragSource =
  | { kind: "part"; partId: string; name: string; slotType: string | null }
  | { kind: "slot"; index: number; partId: string; name: string; slotType: string | null };

export type DragSession = {
  source: DragSource;
  x: number;
  y: number;
  shift: boolean;
  ctrl: boolean;
  over: number | null;
  palette: boolean;
  active: boolean;
};

let swallowClick = false;
let cancelActive: (() => void) | null = null;

export function takeSwallowedClick(): boolean {
  const value = swallowClick;
  swallowClick = false;
  return value;
}

export function cancelDrag(): void {
  cancelActive?.();
}

export function beginDrag(
  event: ReactPointerEvent<HTMLElement>,
  source: DragSource,
  onUpdate: (session: DragSession | null) => void,
  onDrop: (session: DragSession) => void,
): void {
  if (event.button !== 0) return;
  cancelActive?.();
  const pointerId = event.pointerId;
  const originX = event.clientX;
  const originY = event.clientY;
  const touch = event.pointerType === "touch";
  let active = false;
  let timer = 0;
  let finished = false;

  const sessionAt = (x: number, y: number, shift: boolean, ctrl: boolean, isActive: boolean): DragSession => {
    const over = slotAt(x, y);
    return {
      source,
      x,
      y,
      shift,
      ctrl,
      over,
      palette: over === null && overPalette(x, y),
      active: isActive,
    };
  };

  const cleanup = () => {
    window.clearTimeout(timer);
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
    window.removeEventListener("keydown", onKey);
    if (cancelActive === cancel) cancelActive = null;
  };

  const cancel = () => {
    if (finished) return;
    finished = true;
    cleanup();
    onUpdate(null);
  };

  const move = (pointer: PointerEvent) => {
    if (pointer.pointerId !== pointerId || finished) return;
    const distance = Math.hypot(pointer.clientX - originX, pointer.clientY - originY);
    if (!touch && distance > 4) active = true;
    if (!active) return;
    pointer.preventDefault();
    autoScroll(pointer.clientX, pointer.clientY);
    onUpdate(sessionAt(pointer.clientX, pointer.clientY, pointer.shiftKey, pointer.ctrlKey || pointer.metaKey, true));
  };

  const end = (pointer: PointerEvent) => {
    if (pointer.pointerId !== pointerId || finished) return;
    finished = true;
    cleanup();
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

  const onKey = (key: KeyboardEvent) => {
    if (key.key !== "Escape" || !active) return;
    key.preventDefault();
    cancel();
  };

  cancelActive = cancel;
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
  window.addEventListener("keydown", onKey);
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

function overPalette(x: number, y: number): boolean {
  const hit = document.elementFromPoint(x, y);
  return Boolean(hit?.closest("[data-drop-zone='palette']"));
}

function autoScroll(x: number, y: number) {
  for (const selector of [".part-list ul", ".schematic-wrap"]) {
    const node = document.querySelector(selector);
    if (!(node instanceof HTMLElement)) continue;
    const box = node.getBoundingClientRect();
    if (x < box.left || x > box.right || y < box.top || y > box.bottom) continue;
    const edge = 28;
    if (y < box.top + edge) node.scrollTop -= 18;
    else if (y > box.bottom - edge) node.scrollTop += 18;
    if (x < box.left + edge) node.scrollLeft -= 18;
    else if (x > box.right - edge) node.scrollLeft += 18;
  }
}
