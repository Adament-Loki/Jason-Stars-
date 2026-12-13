import type { PartCard } from "./api";

export type PartSort = "name" | "mass" | "tech" | "cost";

export type PartFilter = {
  query: string;
  category: string | null;
  sort: PartSort;
};

export function filterParts(parts: readonly PartCard[], filter: PartFilter): PartCard[] {
  const query = filter.query.trim().toLowerCase();
  const shown = parts.filter((part) => {
    if (filter.category && part.category !== filter.category) return false;
    if (!query) return true;
    return part.name.toLowerCase().includes(query) || part.headline.toLowerCase().includes(query) || part.id.toLowerCase().includes(query);
  });
  return shown.sort((left, right) => compare(left, right, filter.sort));
}

export function partCategories(parts: readonly PartCard[]): string[] {
  return [...new Set(parts.map((part) => part.category))].sort((left, right) => left.localeCompare(right));
}

function compare(left: PartCard, right: PartCard, sort: PartSort): number {
  if (sort === "mass") return left.mass - right.mass || left.name.localeCompare(right.name);
  if (sort === "cost") return left.discounted.resources - right.discounted.resources || left.name.localeCompare(right.name);
  if (sort === "tech") return left.sortNumber - right.sortNumber || left.name.localeCompare(right.name);
  return left.name.localeCompare(right.name);
}
