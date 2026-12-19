import type { DesignSlot, ShipDesign } from "@jason-stars/contracts";

/** Mirrors tech-tree/scale42/slot-types.json. The server part list still decides a drop. */
const SLOT_TYPES: Record<string, readonly string[]> = {
  Engine: ["Engine"],
  Scanner: ["Scanner"],
  Shield: ["Shield"],
  Armor: ["Armor"],
  Weapon: ["Beam", "Torpedo"],
  Bomb: ["Bomb"],
  Mining: ["Mining"],
  MineLayer: ["MineLayer"],
  Electrical: ["Electrical"],
  Mechanical: ["Mechanical"],
  ElectricalMechanical: ["Electrical", "Mechanical"],
  ShieldArmor: ["Shield", "Armor"],
  ShieldElectricalMechanical: ["Shield", "Electrical", "Mechanical"],
  ScannerElectricalMechanical: ["Scanner", "Electrical", "Mechanical"],
  ScannerArmorElectricalMechanical: ["Scanner", "Armor", "Electrical", "Mechanical"],
  MineLayerElectricalMechanical: ["MineLayer", "Electrical", "Mechanical"],
  WeaponShield: ["Beam", "Torpedo", "Shield"],
  General: ["Scanner", "Shield", "Armor", "Beam", "Torpedo", "MineLayer", "Electrical", "Mechanical"],
  OrbitalElectrical: ["Orbital", "Electrical"],
  ManeuverEngine: ["ManeuverEngine", "Engine"],
};

export type QuantityMode = "one" | "four" | "fill";

export function quantityMode(shiftKey: boolean, ctrlKey: boolean): QuantityMode {
  if (ctrlKey) return "fill";
  if (shiftKey) return "four";
  return "one";
}

export function isEngineSlot(slotType: string): boolean {
  return slotType === "Engine" || slotType === "ManeuverEngine";
}

/** Click placement. Engine slots fill. Other slots use the modifier, and a plain click adds one. */
export function clickMode(slotType: string, shiftKey: boolean, ctrlKey: boolean): QuantityMode {
  if (isEngineSlot(slotType)) return "fill";
  return quantityMode(shiftKey, ctrlKey);
}

export type PlacementInput = {
  slotType: string;
  capacity: number;
  current: number;
  samePart: boolean;
  shift: boolean;
  ctrl: boolean;
};

/** Resulting quantity for a drop, click, double-click, or keyboard placement. */
export function placementAmount(input: PlacementInput): number {
  const capacity = Math.max(0, Math.trunc(input.capacity));
  if (capacity <= 0) return 0;
  if (isEngineSlot(input.slotType) || input.ctrl) return capacity;
  const step = input.shift ? 4 : 1;
  const base = input.samePart ? Math.max(0, Math.trunc(input.current)) : 0;
  return Math.min(capacity, base + step);
}

export function placementBadge(slotType: string, capacity: number, shift: boolean, ctrl: boolean): string {
  if (isEngineSlot(slotType) || ctrl) return `fill ${capacity}`;
  if (shift) return "+4";
  return "+1";
}

/** Plain drag-off removes the stack. Ctrl removes 1 and Shift removes 4 on normal slots. Engine slots always clear. */
export function dragOffMode(slotType: string, shift: boolean, ctrl: boolean): QuantityMode {
  if (isEngineSlot(slotType) || (!shift && !ctrl)) return "fill";
  if (ctrl) return "one";
  return "four";
}

export function freeName(base: string, used: readonly string[], max: number): string {
  const trimmed = base.trim().slice(0, max);
  const taken = (name: string) => used.some((other) => other.trim().toLowerCase() === name.trim().toLowerCase());
  if (!taken(trimmed)) return trimmed;
  for (let index = 2; index < 1000; index += 1) {
    const suffix = ` ${index}`;
    const candidate = `${base.trim().slice(0, Math.max(1, max - suffix.length))}${suffix}`;
    if (!taken(candidate)) return candidate;
  }
  return trimmed;
}

export function modeLabel(mode: QuantityMode): string {
  if (mode === "fill") return "fill";
  if (mode === "four") return "+4";
  return "+1";
}

export function slotAcceptsType(slotType: string, partSlotType: string | null): boolean {
  if (!partSlotType) return false;
  return (SLOT_TYPES[slotType] ?? []).includes(partSlotType);
}

export function withSlot(slots: DesignSlot[], index: number, partId: string | null, quantity: number): DesignSlot[] {
  const next = slots.filter((slot) => slot.slotIndex !== index);
  if (partId && quantity > 0) next.push({ slotIndex: index, partId, quantity });
  next.sort((left, right) => left.slotIndex - right.slotIndex);
  return next;
}

export function filled(slots: DesignSlot[], index: number): DesignSlot | undefined {
  return slots.find((slot) => slot.slotIndex === index && slot.partId && slot.quantity > 0);
}

export function clampQuantity(capacity: number, quantity: number): number {
  if (!Number.isFinite(quantity)) return 0;
  return Math.max(0, Math.min(capacity, Math.trunc(quantity)));
}

/** Place a part with the shared placement amount. A different part is replaced by that amount. */
export function dropOntoSlot(slots: DesignSlot[], index: number, partId: string, capacity: number, shift: boolean, ctrl: boolean, slotType: string): DesignSlot[] {
  const current = filled(slots, index);
  const quantity = placementAmount({
    slotType,
    capacity,
    current: current?.quantity ?? 0,
    samePart: current?.partId === partId,
    shift,
    ctrl,
  });
  return withSlot(slots, index, partId, quantity);
}

export function removeFromSlot(slots: DesignSlot[], index: number, mode: QuantityMode): DesignSlot[] {
  const current = filled(slots, index);
  if (!current?.partId) return slots;
  if (mode === "fill") return withSlot(slots, index, null, 0);
  const amount = mode === "four" ? 4 : 1;
  return withSlot(slots, index, current.partId, current.quantity - amount);
}

export function moveStack(slots: DesignSlot[], from: number, to: number, fromCapacity: number, toCapacity: number): DesignSlot[] {
  if (from === to) return slots;
  const source = filled(slots, from);
  if (!source?.partId) return slots;
  const target = filled(slots, to);
  if (!target?.partId) {
    const cleared = withSlot(slots, from, null, 0);
    return withSlot(cleared, to, source.partId, Math.min(source.quantity, toCapacity));
  }
  const next = withSlot(slots, from, target.partId, Math.min(target.quantity, fromCapacity));
  return withSlot(next, to, source.partId, Math.min(source.quantity, toCapacity));
}

export function firstOpenSlot(
  slotTypes: readonly { type: string; count: number }[],
  slots: DesignSlot[],
  partSlotType: string | null,
  partId: string,
): number | null {
  for (let index = 0; index < slotTypes.length; index += 1) {
    const slot = slotTypes[index];
    if (!slot || !slotAcceptsType(slot.type, partSlotType)) continue;
    const current = filled(slots, index);
    if (current && current.partId !== partId) continue;
    if (current && current.quantity >= slot.count) continue;
    return index;
  }
  return null;
}

export type History<T> = { past: T[]; present: T; future: T[] };

export function resetHistory<T>(present: T): History<T> {
  return { past: [], present, future: [] };
}

export function pushHistory<T>(history: History<T>, next: T, same: (left: T, right: T) => boolean, coalesce: boolean, limit = 100): History<T> {
  if (same(history.present, next)) return history;
  if (coalesce && history.past.length > 0) return { ...history, present: next, future: [] };
  return { past: [...history.past, history.present].slice(-limit), present: next, future: [] };
}

export function undoHistory<T>(history: History<T>, limit = 100): History<T> {
  const previous = history.past[history.past.length - 1];
  if (previous === undefined) return history;
  return { past: history.past.slice(0, -1), present: previous, future: [history.present, ...history.future].slice(0, limit) };
}

export function redoHistory<T>(history: History<T>, limit = 100): History<T> {
  const next = history.future[0];
  if (next === undefined) return history;
  return { past: [...history.past, history.present].slice(-limit), present: next, future: history.future.slice(1) };
}

export type GridPoint = { x: number; y: number };

export function spatialNeighbor(points: readonly GridPoint[], index: number, direction: "left" | "right" | "up" | "down"): number {
  const origin = points[index];
  if (!origin) return index;
  let best = index;
  let bestScore = Infinity;
  points.forEach((point, candidate) => {
    if (candidate === index) return;
    const dx = point.x - origin.x;
    const dy = point.y - origin.y;
    const primary = direction === "left" ? -dx : direction === "right" ? dx : direction === "up" ? -dy : dy;
    if (primary <= 0.01) return;
    const secondary = direction === "left" || direction === "right" ? Math.abs(dy) : Math.abs(dx);
    const score = primary + secondary * 2;
    if (score < bestScore) {
      bestScore = score;
      best = candidate;
    }
  });
  return best;
}

export function designSignature(design: ShipDesign): string {
  return JSON.stringify({ name: design.name, hullId: design.hullId, slots: design.slots, imageIndex: design.imageIndex, notes: design.notes });
}
