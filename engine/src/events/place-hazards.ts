import {
  RANDOM_EVENT_KINDS,
  WORMHOLE_STABILITIES,
  type Hazard,
  type HazardKind,
  type RandomEventSettings,
  type WormholePair,
  type WormholeStability,
} from "@jason-stars/contracts";
import { boardDistance } from "../board.js";
import type { EventsConfig } from "./config.js";
import { rateValue } from "./rates.js";
import { eventStream } from "./streams.js";

const START_YEAR = 2400;

type Point = { x: number; y: number };

const HAZARD_KINDS = ["asteroidField", "ionicNebula", "methaneCloud"] as const satisfies readonly HazardKind[];

export function placeInitialHazards(input: {
  seed: number;
  edge: number;
  planets: readonly Point[];
  homeworlds: readonly Point[];
  settings: RandomEventSettings;
  config: EventsConfig;
}): { hazards: Hazard[]; wormholePairs: WormholePair[] } {
  const hazards: Hazard[] = [];
  let nextHazard = 1;
  for (const kind of HAZARD_KINDS) {
    const spec = input.config.hazards[kind];
    const count = placedCount(rateValue(spec.initialPerMly2, input.settings.rates[kind]), input.edge, input.config.mly2);
    const rng = eventStream(`${input.seed}:events:init:${kind}`);
    for (let index = 0; index < count; index += 1) {
      const placed = placeHazard(rng, input, spec.radiusLy, spec.lifetimeYears);
      if (!placed) continue;
      hazards.push({
        id: `hazard-${nextHazard}`,
        kind,
        x: placed.x,
        y: placed.y,
        radius: placed.radius,
        createdYear: START_YEAR,
        activeFromYear: START_YEAR,
        expiresYear: placed.expiresYear,
      });
      nextHazard += 1;
    }
  }

  const wormholePairs: WormholePair[] = [];
  const wormholeCount = placedCount(
    rateValue(input.config.wormhole.initialPairsPerMly2, input.settings.rates.wormhole),
    input.edge,
    input.config.mly2,
  );
  const wormholeRng = eventStream(`${input.seed}:events:init:wormhole`);
  let nextWormhole = 1;
  for (let index = 0; index < wormholeCount; index += 1) {
    const placed = placeWormhole(wormholeRng, input);
    if (!placed) continue;
    wormholePairs.push({ id: `wormhole-${nextWormhole}`, ...placed });
    nextWormhole += 1;
  }

  return { hazards, wormholePairs };
}

export function eventsChangeTheMap(settings: RandomEventSettings): boolean {
  return RANDOM_EVENT_KINDS.some((kind) => settings.rates[kind] !== "off");
}

function placedCount(perMly2: number, edge: number, mly2: number): number {
  return Math.round((perMly2 * edge * edge) / mly2);
}

export function placeHazard(
  rng: () => number,
  input: { edge: number; homeworlds: readonly Point[]; config: EventsConfig },
  radiusLy: readonly [number, number],
  lifetimeYears: readonly [number, number] | null,
): { x: number; y: number; radius: number; expiresYear: number | null } | null {
  const clear = input.config.hazards.placement.clearOfHomeworldsLy;
  for (let attempt = 0; attempt < input.config.hazards.placement.maxTries; attempt += 1) {
    const x = drawInt(rng, 0, input.edge - 1);
    const y = drawInt(rng, 0, input.edge - 1);
    const radius = drawInt(rng, radiusLy[0], radiusLy[1]);
    const blocked = input.homeworlds.some(
      (home) => boardDistance(x, y, home.x, home.y, input.edge, input.edge) <= radius + clear,
    );
    if (blocked) continue;
    const life = lifetimeYears === null ? null : drawInt(rng, lifetimeYears[0], lifetimeYears[1]);
    return { x, y, radius, expiresYear: life === null ? null : START_YEAR + life };
  }
  return null;
}

export function placeWormhole(
  rng: () => number,
  input: { edge: number; planets: readonly Point[]; homeworlds: readonly Point[]; config: EventsConfig },
): Omit<WormholePair, "id"> | null {
  const rules = input.config.wormhole;
  const minSep = rules.minMouthSeparationFractionOfEdge * input.edge;
  for (let attempt = 0; attempt < input.config.hazards.placement.maxTries; attempt += 1) {
    const a = { x: drawInt(rng, 0, input.edge - 1), y: drawInt(rng, 0, input.edge - 1) };
    const b = { x: drawInt(rng, 0, input.edge - 1), y: drawInt(rng, 0, input.edge - 1) };
    if (boardDistance(a.x, a.y, b.x, b.y, input.edge, input.edge) < minSep) continue;
    if (nearAny(a, input.planets, rules.clearOfPlanetsLy, input.edge)) continue;
    if (nearAny(b, input.planets, rules.clearOfPlanetsLy, input.edge)) continue;
    if (nearAny(a, input.homeworlds, rules.clearOfHomeworldsLy, input.edge)) continue;
    if (nearAny(b, input.homeworlds, rules.clearOfHomeworldsLy, input.edge)) continue;
    return { a, b, stability: drawStability(rng, rules.stabilityWeights), yearsAtPosition: 0 };
  }
  return null;
}

function nearAny(point: Point, others: readonly Point[], clearance: number, edge: number): boolean {
  return others.some((other) => boardDistance(point.x, point.y, other.x, other.y, edge, edge) <= clearance);
}

function drawStability(rng: () => number, weights: Record<string, number>): WormholeStability {
  let total = 0;
  for (const name of WORMHOLE_STABILITIES) total += weights[name] ?? 0;
  let roll = rng() * total;
  for (const name of WORMHOLE_STABILITIES) {
    roll -= weights[name] ?? 0;
    if (roll < 0) return name;
  }
  return "extremelyVolatile";
}

function drawInt(rng: () => number, lo: number, hi: number): number {
  return lo + Math.floor(rng() * (hi - lo + 1));
}
