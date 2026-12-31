import type { GameEvent, PlayerView } from "@jason-stars/contracts";
import { cycleIndex } from "./hotkeys";

export type FindHit = { kind: "planet" | "fleet"; id: string; name: string; x: number; y: number };

export function planetNumber(id: string): number {
  const match = /(\d+)$/.exec(id);
  return match ? Number(match[1]) : Number.POSITIVE_INFINITY;
}

export function ownedPlanetIds(view: PlayerView): string[] {
  return view.planets
    .filter((planet) => planet.owned)
    .slice()
    .sort((left, right) => planetNumber(left.id) - planetNumber(right.id) || left.name.localeCompare(right.name))
    .map((planet) => planet.id);
}

export function ownedFleetIds(view: PlayerView): string[] {
  return view.fleets
    .filter((fleet) => fleet.owned)
    .slice()
    .sort((left, right) => left.num - right.num || left.id.localeCompare(right.id))
    .map((fleet) => fleet.id);
}

export function ownedCycleIds(view: PlayerView): string[] {
  return [...ownedPlanetIds(view), ...ownedFleetIds(view)];
}

export function starbasePlanetIds(view: PlayerView): string[] {
  return view.planets
    .filter((planet) => planet.owned && planet.starbase)
    .slice()
    .sort((left, right) => planetNumber(left.id) - planetNumber(right.id) || left.name.localeCompare(right.name))
    .map((planet) => planet.id);
}

export function seenFleetIds(view: PlayerView): string[] {
  return view.fleets
    .filter((fleet) => !fleet.owned)
    .slice()
    .sort((left, right) => left.id.localeCompare(right.id))
    .map((fleet) => fleet.id);
}

export function cycleId(ids: string[], current: string | null, step: number): string | null {
  const index = current ? ids.indexOf(current) : -1;
  const next = cycleIndex(ids.length, index, step);
  return next < 0 ? null : ids[next] ?? null;
}

export function lowestOwnedPlanetId(view: PlayerView): string | null {
  return ownedPlanetIds(view)[0] ?? null;
}

export function lowestOwnedFleetId(view: PlayerView): string | null {
  return ownedFleetIds(view)[0] ?? null;
}

export function findNamed(view: PlayerView, query: string): FindHit | null {
  const needle = query.trim().toLowerCase();
  if (!needle) return null;
  const planets = view.planets
    .filter((planet) => planet.owned || planet.intel)
    .map((planet) => ({ kind: "planet" as const, id: planet.id, name: planet.name, x: planet.x, y: planet.y }));
  const fleets = view.fleets
    .filter((fleet) => fleet.owned)
    .map((fleet) => ({ kind: "fleet" as const, id: fleet.id, name: fleet.name, x: fleet.x, y: fleet.y }));
  const hits = [...planets, ...fleets];
  return hits.find((hit) => hit.name.toLowerCase() === needle)
    ?? hits.find((hit) => hit.name.toLowerCase().includes(needle))
    ?? null;
}

export function messageTarget(message: GameEvent): { kind: "planet" | "fleet" | "battle"; id: string } | null {
  if (typeof message.payload.planetId === "string") return { kind: "planet", id: message.payload.planetId };
  if (typeof message.payload.fleetId === "string") return { kind: "fleet", id: message.payload.fleetId };
  if (typeof message.payload.battleId === "string") return { kind: "battle", id: message.payload.battleId };
  return null;
}

export function selectionPoint(view: PlayerView, selectedId: string | null, selectedPoint: { x: number; y: number } | null): { x: number; y: number } | null {
  if (selectedId) {
    const planet = view.planets.find((item) => item.id === selectedId);
    if (planet) return { x: planet.x, y: planet.y };
    const fleet = view.fleets.find((item) => item.id === selectedId);
    if (fleet) return { x: fleet.x, y: fleet.y };
  }
  return selectedPoint;
}
