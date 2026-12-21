import type { Hazard, HazardIntel, WormholePair } from "@jason-stars/contracts";
import { estimateHazardRisk, hazardEffectsAt, wormholeShortcut } from "@jason-stars/engine/events/client";
import { tactics } from "../tactics.js";
import type { World } from "../state/world.js";

export type RouteRole = "colony" | "freighter" | "war" | "scout";

export type RouteChoice = {
  warp: number;
  via: { id: string; x: number; y: number } | null;
  wormholeId: string | null;
  reason: string | null;
};

const VOLATILE = new Set(["volatile", "extremelyVolatile"]);

export function knownHazards(world: World): Hazard[] {
  return world.view.hazards
    .filter((hazard) => !hazard.stale)
    .map((hazard) => asHazard(hazard));
}

export function chooseRoute(input: {
  from: { x: number; y: number };
  to: { x: number; y: number };
  edge: number;
  requestedWarp: number;
  role: RouteRole;
  riskWeight: number;
  hazards: readonly HazardIntel[];
  stops: readonly { id: string; x: number; y: number }[];
  wormholes: readonly { id: string; a?: { x: number; y: number }; b?: { x: number; y: number }; stability?: string }[];
}): RouteChoice {
  const config = tactics();
  const live = input.hazards.filter((hazard) => !hazard.stale).map(asHazard);
  const direct = riskOf(input.from, input.to, input.requestedWarp, input.edge, live);
  const safe = Math.min(input.requestedWarp, config.asteroid.safeWarp);
  const slowed = riskOf(input.from, input.to, safe, input.edge, live);
  let warp = input.requestedWarp;
  let reason: string | null = null;
  if (direct.expectedDamage > 0 && slowed.expectedDamage < direct.expectedDamage && input.riskWeight >= 0.8) {
    warp = safe;
    reason = `slowed to warp ${safe} through asteroid risk`;
  }
  const detour = bestDetour(input.from, input.to, input.edge, input.stops, live, input.role);
  if (detour && (input.role === "colony" || input.role === "freighter" || direct.expectedDamage * input.riskWeight > 40)) {
    return { warp, via: detour, wormholeId: null, reason: `rerouted around asteroid field, +${Math.round(detour.extra)} ly` };
  }
  const pair = safeWormhole(input);
  if (pair && direct.expectedDamage > 0) {
    return { warp, via: null, wormholeId: pair, reason: `used wormhole ${pair}` };
  }
  return { warp, via: null, wormholeId: null, reason };
}

export function effectsAt(world: World, point: { x: number; y: number }): { id: string; kind: Hazard["kind"]; effect: string }[] {
  return hazardEffectsAt(point, knownHazards(world), Math.max(world.size.x, world.size.y));
}

function asHazard(hazard: HazardIntel): Hazard {
  return {
    id: hazard.id,
    kind: hazard.kind,
    x: hazard.x,
    y: hazard.y,
    radius: hazard.radius,
    createdYear: hazard.firstSeenYear,
    activeFromYear: hazard.firstSeenYear,
    expiresYear: null,
  };
}

function riskOf(from: { x: number; y: number }, to: { x: number; y: number }, warp: number, edge: number, hazards: Hazard[]) {
  const config = tactics().asteroid;
  return estimateHazardRisk({
    from,
    to,
    warp,
    edge,
    hazards,
    safeWarp: config.safeWarp,
    perLyChance: config.perLyChance,
    perHitDamage: config.perHitDamage,
    damageFactor: config.damageFactor,
  });
}

function bestDetour(
  from: { x: number; y: number },
  to: { x: number; y: number },
  edge: number,
  stops: readonly { id: string; x: number; y: number }[],
  hazards: Hazard[],
  role: RouteRole,
): ({ id: string; x: number; y: number } & { extra: number }) | null {
  const direct = distance(from, to, edge);
  if (direct <= 0) return null;
  const crossing = riskOf(from, to, 6, edge, hazards).expectedDamage;
  if (crossing <= 0) return null;
  let best: ({ id: string; x: number; y: number } & { extra: number }) | null = null;
  for (const stop of stops) {
    if (distance(stop, to, edge) < 1 || distance(from, stop, edge) < 1) continue;
    const extra = distance(from, stop, edge) + distance(stop, to, edge) - direct;
    if (extra < 0 || extra > direct * tactics().detourLimit) continue;
    if (role === "colony" || role === "freighter") {
      if (riskOf(from, stop, 6, edge, hazards).expectedDamage > 0) continue;
      if (riskOf(stop, to, 6, edge, hazards).expectedDamage > 0) continue;
    }
    if (!best || extra < best.extra || (extra === best.extra && stop.id < best.id)) best = { ...stop, extra };
  }
  return best;
}

function safeWormhole(input: {
  from: { x: number; y: number };
  to: { x: number; y: number };
  edge: number;
  wormholes: readonly { id: string; a?: { x: number; y: number }; b?: { x: number; y: number }; stability?: string }[];
}): string | null {
  const pairs: WormholePair[] = [];
  for (const hole of input.wormholes) {
    if (!hole.a || !hole.b) continue;
    if (hole.stability && VOLATILE.has(hole.stability)) continue;
    pairs.push({
      id: hole.id,
      a: hole.a,
      b: hole.b,
      stability: hole.stability === "rockSolid" || hole.stability === "stable" || hole.stability === "mostlyStable" || hole.stability === "average" || hole.stability === "slightlyVolatile" ? hole.stability : "stable",
      yearsAtPosition: 0,
    });
  }
  const shortcut = wormholeShortcut(input.from, input.to, pairs, input.edge);
  return shortcut?.id ?? null;
}

function distance(from: { x: number; y: number }, to: { x: number; y: number }, edge: number): number {
  const dx = wrap(to.x - from.x, edge);
  const dy = wrap(to.y - from.y, edge);
  return Math.hypot(dx, dy);
}

function wrap(delta: number, edge: number): number {
  let value = delta;
  if (value > edge / 2) value -= edge;
  if (value < -edge / 2) value += edge;
  return value;
}
