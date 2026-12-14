import type { Requirements, StatRow, TechLevels } from "@jason-stars/contracts";
import { requirementLevels } from "../research/combined.js";
import { FIELDS, emptyLevels, type Field } from "../research/fields.js";
import type { TechPart, TechRegistry } from "../research/library.js";

export type PartBrief = {
  image: string;
  description: string;
  sortNumber: number;
  headline: string;
  statRows: StatRow[];
  techLevel: TechLevels;
  missing: Record<Field, number>;
  requires: Requirements;
};

export function describePart(part: TechPart, registry: TechRegistry, prt: string, have?: TechLevels): PartBrief {
  return brief(part, registry, prt, have, [
    row("Mass", `${part.mass} kT`),
    row("Ironium", String(part.cost.ironium)),
    row("Boranium", String(part.cost.boranium)),
    row("Germanium", String(part.cost.germanium)),
    row("Resources", String(part.cost.resources)),
    ...statRows(part),
  ]);
}

export function describeHull(part: TechPart, registry: TechRegistry, prt: string, have?: TechLevels): PartBrief {
  const slots = part.slots.map((slot) => `${slot.count} ${slot.type}`).join(", ");
  return brief(part, registry, prt, have, [
    row("Mass", `${part.mass} kT`),
    row("Class", part.sizeClass ?? part.category),
    row("Slots", slots || "none"),
    row("Armor", String(numberStat(part.stats.armor))),
    row("Cargo", `${numberStat(part.stats.cargoCapacity)} kT`),
    row("Resources", String(part.cost.resources)),
  ]);
}

function brief(part: TechPart, registry: TechRegistry, prt: string, have: TechLevels | undefined, statRows: StatRow[]): PartBrief {
  const required = requirementLevels(part, (id) => registry.parts.get(id), prt);
  const levels = have ?? emptyLevels();
  const missing = emptyLevels();
  for (const field of FIELDS) missing[field] = Math.max(0, (required[field] ?? 0) - (levels[field] ?? 0));
  const techLevel = emptyLevels();
  for (const field of FIELDS) techLevel[field] = required[field] ?? 0;
  return {
    image: part.image,
    description: part.description || part.name,
    sortNumber: part.sortNumber,
    headline: `${part.name} · ${part.category}`,
    statRows: statRows.filter((row) => row.value !== "" && row.value !== "0 kT" || row.label === "Mass" || row.label === "Resources"),
    techLevel,
    missing,
    requires: {
      techLevel,
      requiresPRT: [...part.requiresPRT],
      bannedPRT: [...part.bannedPRT],
      requiresLRT: [...part.requiresLRT],
      bannedLRT: [...part.bannedLRT],
    },
  };
}

function statRows(part: TechPart): StatRow[] {
  const keys = ["idealSpeed", "power", "range", "shield", "armor", "initiative", "accuracy", "cloakUnits"];
  const rows: StatRow[] = [];
  for (const key of keys) {
    const value = part.stats[key];
    if (typeof value !== "number") continue;
    rows.push(row(labelFor(key), String(value)));
  }
  return rows;
}

function labelFor(key: string): string {
  if (key === "idealSpeed") return "Ideal warp";
  if (key === "cloakUnits") return "Cloak units";
  return key.slice(0, 1).toUpperCase() + key.slice(1);
}

function row(label: string, value: string): StatRow {
  return { label, value };
}

function numberStat(value: unknown): number {
  return typeof value === "number" ? value : 0;
}
