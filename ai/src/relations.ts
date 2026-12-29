import type { Relation } from "@jason-stars/contracts";
import type { World } from "./state/world.js";

export function lockedPlayers(world: World): Set<number> {
  const raw = world.view.derived?.lockedRelations;
  if (!Array.isArray(raw)) return new Set();
  return new Set(raw.filter((item): item is number => typeof item === "number"));
}

export function relationTo(world: World, other: number): Relation | undefined {
  return world.view.me.relations[String(other)];
}

/** Teammates are locked friends. The AI never treats them as a target. */
export function isTeammate(world: World, other: number | null): boolean {
  if (other === null || other === world.me) return false;
  return lockedPlayers(world).has(other);
}

export function isFriendly(world: World, other: number | null): boolean {
  if (other === null || other === world.me) return true;
  if (isTeammate(world, other)) return true;
  return relationTo(world, other) === "friend";
}

export function knownPlayers(world: World): number[] {
  const known = new Set<number>();
  for (const planet of world.seen) {
    if (planet.ownerKnown && planet.owner !== null && planet.owner !== world.me) known.add(planet.owner);
  }
  for (const fleet of world.view.fleets) {
    if (!fleet.owned && fleet.owner !== world.me) known.add(fleet.owner);
  }
  for (const player of world.view.players) {
    if (player.num !== world.me && player.status === "active") known.add(player.num);
  }
  return [...known].sort((left, right) => left - right);
}
