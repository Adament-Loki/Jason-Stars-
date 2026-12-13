import type { Hazard, HazardIntel, RandomEventSettings } from "@jason-stars/contracts";
import { boardDistance, wrapDelta } from "../board.js";
import type { EventsConfig } from "./config.js";
import { placeHazard } from "./place-hazards.js";
import { rateValue } from "./rates.js";
import { drawCount, eventStream } from "./streams.js";

export type Point = { x: number; y: number };

const HAZARD_KINDS = ["asteroidField", "ionicNebula", "methaneCloud"] as const;

export function isActive(hazard: Hazard, year: number): boolean {
  return hazard.activeFromYear <= year && (hazard.expiresYear === null || year < hazard.expiresYear);
}

export function hazardContains(hazard: Hazard, point: Point, edge: number): boolean {
  return boardDistance(point.x, point.y, hazard.x, hazard.y, edge, edge) <= hazard.radius;
}

/** Length of the unwrapped segment that lies inside the disc. A point has length 0. */
export function segmentLengthInside(a: Point, b: Point, hazard: Hazard, edge: number): number {
  const ux = wrapDelta(b.x - a.x, edge);
  const uy = wrapDelta(b.y - a.y, edge);
  const cx = wrapDelta(hazard.x - a.x, edge);
  const cy = wrapDelta(hazard.y - a.y, edge);
  const span = Math.hypot(ux, uy);
  if (span === 0) return 0;
  const quadA = span * span;
  const quadB = -2 * (ux * cx + uy * cy);
  const quadC = cx * cx + cy * cy - hazard.radius * hazard.radius;
  const disc = quadB * quadB - 4 * quadA * quadC;
  if (disc < 0) return 0;
  const root = Math.sqrt(disc);
  const t0 = (-quadB - root) / (2 * quadA);
  const t1 = (-quadB + root) / (2 * quadA);
  const lo = Math.max(0, Math.min(t0, t1));
  const hi = Math.min(1, Math.max(t0, t1));
  if (hi <= lo) return 0;
  return (hi - lo) * span;
}

export function hazardsAt(hazards: readonly Hazard[], point: Point, edge: number, year: number): Hazard[] {
  return hazards.filter((hazard) => isActive(hazard, year) && hazardContains(hazard, point, edge));
}

export function dropExpired(hazards: readonly Hazard[], year: number): Hazard[] {
  return hazards.filter((hazard) => hazard.expiresYear === null || year < hazard.expiresYear);
}

export function spawnHazards(input: {
  gameSeed: string;
  year: number;
  edge: number;
  hazards: readonly Hazard[];
  nextHazardId: number;
  settings: RandomEventSettings;
  homeworlds: readonly Point[];
  config: EventsConfig;
}): { hazards: Hazard[]; nextHazardId: number } {
  let hazards = dropExpired(input.hazards, input.year);
  let nextHazardId = input.nextHazardId;
  const area = (input.edge * input.edge) / input.config.mly2;
  for (const kind of HAZARD_KINDS) {
    const spec = input.config.hazards[kind];
    const rng = eventStream(`${input.gameSeed}:${input.year}:events:${kind}`);
    const wanted = drawCount(rng, rateValue(spec.spawnPerYearPerMly2, input.settings.rates[kind]) * area);
    const cap = Math.round(rateValue(spec.maxActivePerMly2, input.settings.rates[kind]) * area);
    for (let index = 0; index < wanted; index += 1) {
      const placed = placeHazard(
        rng,
        { edge: input.edge, homeworlds: input.homeworlds, config: input.config },
        spec.radiusLy,
        spec.lifetimeYears,
      );
      const active = hazards.filter((hazard) => hazard.kind === kind && isActive(hazard, input.year + 1)).length;
      if (!placed || active >= cap) continue;
      hazards = [
        ...hazards,
        {
          id: `hazard-${nextHazardId}`,
          kind,
          x: placed.x,
          y: placed.y,
          radius: placed.radius,
          createdYear: input.year,
          activeFromYear: input.year + input.config.hazards.placement.activeDelayYears,
          expiresYear: placed.expiresYear === null ? null : input.year + (placed.expiresYear - 2400),
        },
      ];
      nextHazardId += 1;
    }
  }
  return { hazards, nextHazardId };
}

export type AsteroidHit = { hazardId: string; lyInside: number; hits: number; damage: number };

export function resolveAsteroidHits(input: {
  from: Point;
  to: Point;
  warp: number;
  edge: number;
  year: number;
  hazards: readonly Hazard[];
  rng: () => number;
  safeWarp: number;
  perLyChance: number;
  perHitDamage: number;
  damageFactor: number;
  hitChanceFactor: number;
}): AsteroidHit[] {
  if (input.warp <= input.safeWarp) return [];
  const chance = input.perLyChance * input.hitChanceFactor;
  const fields = input.hazards
    .filter((hazard) => hazard.kind === "asteroidField" && isActive(hazard, input.year))
    .slice()
    .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  const hits: AsteroidHit[] = [];
  for (const hazard of fields) {
    const lyInside = segmentLengthInside(input.from, input.to, hazard, input.edge);
    if (lyInside <= 0) continue;
    const whole = Math.floor(lyInside);
    const fraction = lyInside - whole;
    let count = 0;
    for (let step = 0; step < whole; step += 1) {
      if (input.rng() < chance) count += 1;
    }
    if (fraction > 0 && input.rng() < chance * fraction) count += 1;
    hits.push({
      hazardId: hazard.id,
      lyInside,
      hits: count,
      damage: count * input.perHitDamage * input.damageFactor,
    });
  }
  return hits;
}

export function detectHazards(input: {
  year: number;
  edge: number;
  hazards: readonly Hazard[];
  sources: readonly { name: string; x: number; y: number; range: number }[];
  fleetPositions: readonly { id: string; x: number; y: number; wasInside: readonly string[] }[];
  intel: Readonly<Record<string, HazardIntel>>;
}): { intel: Record<string, HazardIntel>; detected: string[]; gone: string[]; entered: { fleetId: string; hazardId: string }[] } {
  const intel: Record<string, HazardIntel> = { ...input.intel };
  const detected: string[] = [];
  const gone: string[] = [];
  const entered: { fleetId: string; hazardId: string }[] = [];
  const live = new Set(input.hazards.map((hazard) => hazard.id));
  for (const hazard of input.hazards) {
    if (!isActive(hazard, input.year)) continue;
    const seen =
      input.sources.some(
        (source) => boardDistance(source.x, source.y, hazard.x, hazard.y, input.edge, input.edge) <= source.range + hazard.radius,
      ) || input.fleetPositions.some((fleet) => hazardContains(hazard, fleet, input.edge));
    if (!seen) continue;
    const previous = intel[hazard.id];
    intel[hazard.id] = {
      id: hazard.id,
      kind: hazard.kind,
      x: hazard.x,
      y: hazard.y,
      radius: hazard.radius,
      firstSeenYear: previous?.firstSeenYear ?? input.year,
      lastSeenYear: input.year,
      stale: false,
    };
    if (!previous) detected.push(hazard.id);
  }
  for (const fleet of input.fleetPositions) {
    for (const hazard of input.hazards) {
      if (!isActive(hazard, input.year) || !hazardContains(hazard, fleet, input.edge)) continue;
      if (!fleet.wasInside.includes(hazard.id)) entered.push({ fleetId: fleet.id, hazardId: hazard.id });
    }
  }
  for (const [id, memory] of Object.entries(intel)) {
    if (live.has(id)) continue;
    const covered = input.sources.some(
      (source) => boardDistance(source.x, source.y, memory.x, memory.y, input.edge, input.edge) <= source.range + memory.radius,
    );
    if (covered) {
      delete intel[id];
      gone.push(id);
    } else if (!memory.stale) {
      intel[id] = { ...memory, stale: true };
    }
  }
  return { intel, detected, gone, entered };
}
