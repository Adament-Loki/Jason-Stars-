import type { ShipDesign, ShipDesignFile } from "@jason-stars/contracts";

export function toShipDesignFile(design: ShipDesign): ShipDesignFile {
  return {
    kind: "ship-design",
    version: 1,
    owner: 1,
    design: {
      id: design.id,
      owner: 1,
      name: design.name,
      hullId: design.hullId,
      slots: design.slots.flatMap((slot) => {
        if (!slot.partId || slot.quantity <= 0) return [];
        return [{ slotIndex: slot.slotIndex, componentId: slot.partId, count: slot.quantity }];
      }),
    },
  };
}

export function fromShipDesignFile(body: unknown): { ok: true; design: ShipDesign } | { ok: false; message: string } {
  const source = record(body);
  if (!source || source.kind !== "ship-design" || source.version !== 1 || source.owner !== 1) {
    return { ok: false, message: "Design file must be a version 1 ship-design owned by player 1." };
  }
  const design = record(source.design);
  if (!design || typeof design.hullId !== "string" || typeof design.name !== "string") {
    return { ok: false, message: "Design file is missing a hull or a name." };
  }
  if (design.owner !== 1) return { ok: false, message: "Design file owner must be 1." };
  const slots = Array.isArray(design.slots)
    ? design.slots.flatMap((slot) => {
        const row = record(slot);
        if (!row || typeof row.slotIndex !== "number" || typeof row.componentId !== "string" || typeof row.count !== "number") return [];
        return [{ slotIndex: row.slotIndex, partId: row.componentId, quantity: row.count }];
      })
    : [];
  const kind = design.kind === "starbase" ? "starbase" : "ship";
  return {
    ok: true,
    design: {
      id: typeof design.id === "string" ? design.id : "",
      empireId: "file",
      kind,
      name: design.name,
      notes: typeof design.notes === "string" ? design.notes : "",
      hullId: design.hullId,
      imageIndex: typeof design.imageIndex === "number" ? design.imageIndex : 0,
      slots,
      version: typeof design.version === "number" ? design.version : 1,
      createdTurn: 0,
      libraryVersion: "",
      ownerKind: "own",
      obsolete: false,
    },
  };
}

function record(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}
