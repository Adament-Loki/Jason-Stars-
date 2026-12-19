import type { PartCard } from "./api";
import { slotMarker } from "./slotStyle";

export type PartSort = "name" | "mass" | "tech" | "cost" | "keyStat";
export type SortDirection = "asc" | "desc";

export type PartFilter = {
  query: string;
  category: string | null;
  sort: PartSort;
  direction?: SortDirection;
};

const KEY_STAT_LABEL: Record<string, string> = {
  Engine: "Ideal warp",
  BeamWeapon: "Power",
  Torpedo: "Power",
  Shield: "Shield",
  Armor: "Armor",
  Scanner: "Range",
  Electrical: "Cloak units",
  Mechanical: "Cargo bonus",
  Bomb: "Kill rate",
  MineLayer: "Mine rate",
  MineRobot: "Mining rate",
  Orbital: "Packet speed",
};

export function filterParts(parts: readonly PartCard[], filter: PartFilter): PartCard[] {
  const query = filter.query.trim().toLowerCase();
  const shown = parts.filter((part) => {
    if (filter.category && part.category !== filter.category) return false;
    if (!query) return true;
    const marker = slotMarker(part.slotType ?? part.category).toLowerCase();
    return part.name.toLowerCase().includes(query)
      || part.headline.toLowerCase().includes(query)
      || part.id.toLowerCase().includes(query)
      || part.category.toLowerCase().includes(query)
      || marker.includes(query);
  });
  const direction = filter.direction === "desc" ? -1 : 1;
  return shown.sort((left, right) => direction * compare(left, right, filter.sort) || left.name.localeCompare(right.name));
}

export function partCategories(parts: readonly PartCard[]): string[] {
  return [...new Set(parts.map((part) => part.category))].sort((left, right) => left.localeCompare(right));
}

export function keyStatValue(part: PartCard): number {
  if (typeof part.keyStat === "number") return part.keyStat;
  const label = KEY_STAT_LABEL[part.category];
  const row = label ? part.statRows.find((item) => item.label === label) : undefined;
  const parsed = row ? Number.parseFloat(row.value) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : part.sortNumber;
}

export function techLevel(part: PartCard): number {
  return Math.max(0, ...Object.values(part.techLevel));
}

function compare(left: PartCard, right: PartCard, sort: PartSort): number {
  if (sort === "mass") return left.mass - right.mass;
  if (sort === "cost") return left.discounted.resources - right.discounted.resources;
  if (sort === "tech") return techLevel(left) - techLevel(right) || left.sortNumber - right.sortNumber;
  if (sort === "keyStat") return left.category.localeCompare(right.category) || keyStatValue(left) - keyStatValue(right);
  return left.name.localeCompare(right.name);
}
