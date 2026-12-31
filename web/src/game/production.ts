import type { PlayerView, ProductionTemplate, QueueItem, ShipDesign } from "@jason-stars/contracts";

export const BUILDABLE: { kind: QueueItem["kind"]; label: string }[] = [
  { kind: "mines", label: "Mines" },
  { kind: "factories", label: "Factories" },
  { kind: "defenses", label: "Defenses" },
  { kind: "alchemy", label: "Alchemy" },
  { kind: "terraform", label: "Terraform" },
  { kind: "scanner", label: "Scanner" },
  { kind: "autoMines", label: "Auto mines" },
  { kind: "autoFactories", label: "Auto factories" },
  { kind: "autoDefenses", label: "Auto defenses" },
  { kind: "autoAlchemy", label: "Auto alchemy" },
  { kind: "autoMaxTerraform", label: "Auto max terraform" },
  { kind: "autoMinTerraform", label: "Auto min terraform" },
  { kind: "autoPackets", label: "Auto packets" },
  { kind: "packet", label: "Packet" },
];

const PACKET_MIX_LABEL: Record<Extract<QueueItem, { kind: "packet" }>["mix"], string> = {
  ironium: "Ironium",
  boranium: "Boranium",
  germanium: "Germanium",
  mixed: "mixed",
};

export function queueLabel(item: QueueItem, designs: ShipDesign[]): string {
  if (item.kind === "ship" || item.kind === "starbase") {
    const design = designs.find((row) => row.id === item.designId);
    return `${design?.name ?? "Ship"} × ${item.quantity}`;
  }
  if (item.kind === "packet") return `Packet, ${PACKET_MIX_LABEL[item.mix]} × ${item.quantity}`;
  const known = BUILDABLE.find((row) => row.kind === item.kind);
  return `${known?.label ?? item.kind} × ${item.quantity}`;
}

export function queueEtaText(queueLength: number, estimate: { years: number; blocked: boolean; reason: string | null } | null): string {
  if (queueLength === 0) return "Nothing queued";
  if (!estimate) return "Queue ETA: —";
  if (estimate.blocked) return `Queue ETA: Blocked: ${estimate.reason ?? "unknown"}`;
  return `Queue ETA: ${estimate.years} year${estimate.years === 1 ? "" : "s"}`;
}

export function starbaseStatus(name: string, damage: number): string {
  if (damage === 0) return `${name}, undamaged`;
  return `${name}, ${damage}% damage`;
}

export function makeQueueItem(kind: QueueItem["kind"], quantity: number, designId: string, designs: ShipDesign[]): QueueItem | null {
  if (kind === "ship") {
    if (!designs.some((design) => design.id === designId && design.kind === "ship")) return null;
    return { kind, designId, quantity };
  }
  if (kind === "starbase") {
    const id = designs.some((design) => design.id === designId && design.kind === "starbase")
      ? designId
      : designs.find((design) => design.kind === "starbase")?.id;
    if (!id) return null;
    return { kind, designId: id, quantity: 1 };
  }
  if (kind === "packet") return { kind, mix: "mixed", quantity };
  return { kind, quantity };
}

export function withQueueQuantity(item: QueueItem, quantity: number): QueueItem {
  const next = Math.max(1, Math.floor(quantity) || 1);
  if (item.kind === "starbase") return { ...item, quantity: 1 };
  return { ...item, quantity: next };
}

export function moveQueueItem(items: QueueItem[], index: number, delta: number): QueueItem[] {
  const next = [...items];
  const target = index + delta;
  const current = next[index];
  const swap = next[target];
  if (!current || !swap) return items;
  next[index] = swap;
  next[target] = current;
  return next;
}

export function productionTemplates(view: PlayerView): ProductionTemplate[] {
  const derived = view.derived ?? {};
  return Array.isArray(derived.productionTemplates) ? derived.productionTemplates as ProductionTemplate[] : [];
}
