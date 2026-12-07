import type { ShipDesign } from "@jason-stars/contracts";

export function setQuantity(design: ShipDesign, slotIndex: number, partId: string | null, quantity: number): ShipDesign {
  const slots = design.slots.filter((slot) => slot.slotIndex !== slotIndex);
  if (partId && quantity > 0) slots.push({ slotIndex, partId, quantity });
  slots.sort((left, right) => left.slotIndex - right.slotIndex);
  return { ...design, slots };
}

export function addPart(design: ShipDesign, slotIndex: number, partId: string, amount = 1): ShipDesign {
  const current = design.slots.find((slot) => slot.slotIndex === slotIndex);
  if (!current || current.partId !== partId) return setQuantity(design, slotIndex, partId, amount);
  return setQuantity(design, slotIndex, partId, current.quantity + amount);
}

export function removePart(design: ShipDesign, slotIndex: number, amount = 1): ShipDesign {
  const current = design.slots.find((slot) => slot.slotIndex === slotIndex);
  if (!current?.partId) return design;
  return setQuantity(design, slotIndex, current.partId, current.quantity - amount);
}

export function replacePart(design: ShipDesign, slotIndex: number, partId: string): ShipDesign {
  const current = design.slots.find((slot) => slot.slotIndex === slotIndex);
  return setQuantity(design, slotIndex, partId, current?.quantity ?? 1);
}

export function movePart(design: ShipDesign, fromIndex: number, toIndex: number): ShipDesign {
  const source = design.slots.find((slot) => slot.slotIndex === fromIndex);
  if (!source?.partId || source.quantity <= 0 || fromIndex === toIndex) return design;
  const cleared = setQuantity(design, fromIndex, null, 0);
  return setQuantity(cleared, toIndex, source.partId, source.quantity);
}
