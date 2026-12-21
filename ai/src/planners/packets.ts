import { specOf, type World } from "../state/world.js";
import { tactics } from "../tactics.js";
import { note } from "../trace.js";
import type { TurnDraft } from "../types.js";

export function planPackets(world: World, draft: TurnDraft): void {
  const drivers = world.owned.filter((planet) => driverSpeed(world, planet.starbase?.designId ?? null) !== null);
  if (drivers.length === 0) return;
  for (const source of drivers) {
    const rich = richest(source.surface);
    if (!rich || rich.amount < tactics().packetSurplus) continue;
    const dest = world.owned
      .filter((planet) => planet.id !== source.id)
      .sort((left, right) => left.surface[rich.mineral] - right.surface[rich.mineral] || left.id.localeCompare(right.id))[0];
    if (!dest || dest.surface[rich.mineral] >= source.surface[rich.mineral]) continue;
    const speed = driverSpeed(world, source.starbase?.designId ?? null) ?? 5;
    draft.ops.push({ op: "setPacketTarget", planetId: source.id, targetPlanetId: dest.id, warp: Math.max(1, Math.min(13, Math.round(speed))) });
    note(draft, `aimed a ${rich.mineral} packet from ${source.id} at ${dest.id}`);
  }
}

function driverSpeed(world: World, designId: string | null): number | null {
  if (!designId) return null;
  const design = world.designs.find((item) => item.id === designId);
  if (!design) return null;
  try {
    return specOf(world, design).utility.massDriverSpeed;
  } catch {
    return null;
  }
}

function richest(surface: { ironium: number; boranium: number; germanium: number }): { mineral: "ironium" | "boranium" | "germanium"; amount: number } | null {
  const rows = [
    { mineral: "ironium" as const, amount: surface.ironium },
    { mineral: "boranium" as const, amount: surface.boranium },
    { mineral: "germanium" as const, amount: surface.germanium },
  ].sort((left, right) => right.amount - left.amount || left.mineral.localeCompare(right.mineral));
  return rows[0] ?? null;
}
