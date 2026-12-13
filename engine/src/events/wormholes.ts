import type { RandomEventSettings, WormholePair } from "@jason-stars/contracts";
import type { EventsConfig } from "./config.js";
import { placeWormhole } from "./place-hazards.js";
import { rateValue } from "./rates.js";
import { drawCount, eventStream } from "./streams.js";

export function wormholeStreams(gameSeed: string, year: number): { collapse: () => number; spawn: () => number; place: () => number } {
  return {
    collapse: eventStream(`${gameSeed}:${year}:events:wormhole:collapse`),
    spawn: eventStream(`${gameSeed}:${year}:events:wormhole:spawn`),
    place: eventStream(`${gameSeed}:${year}:events:wormhole:place`),
  };
}

/** Drop pairs that collapse this year. Each pair consumes one roll. Survivors gain a year at this position. Jump and jiggle are not here. */
export function collapseWormholes(input: {
  pairs: readonly WormholePair[];
  rng: () => number;
  config: EventsConfig;
}): { pairs: WormholePair[]; collapsed: string[] } {
  const collapsed: string[] = [];
  const pairs: WormholePair[] = [];
  for (const pair of [...input.pairs].sort((a, b) => a.id.localeCompare(b.id))) {
    const chance = input.config.wormhole.collapsePerYear[pair.stability] ?? 0;
    if (input.rng() < chance) collapsed.push(pair.id);
    else pairs.push({ ...pair, yearsAtPosition: pair.yearsAtPosition + 1 });
  }
  return { pairs, collapsed };
}

/** Open new pairs up to the cap. A failed placement is skipped. A roll past the cap still spends the placement stream. */
export function spawnWormholes(input: {
  pairs: readonly WormholePair[];
  edge: number;
  planets: readonly { x: number; y: number }[];
  homeworlds: readonly { x: number; y: number }[];
  settings: RandomEventSettings;
  config: EventsConfig;
  countRng: () => number;
  placeRng: () => number;
  nextId: number;
}): { pairs: WormholePair[]; nextId: number } {
  const area = (input.edge * input.edge) / input.config.mly2;
  const expected = rateValue(input.config.wormhole.spawnPerYearPerMly2, input.settings.rates.wormhole) * area;
  const count = drawCount(input.countRng, expected);
  const cap = Math.round(rateValue(input.config.wormhole.maxPairsPerMly2, input.settings.rates.wormhole) * area);
  const pairs = [...input.pairs];
  let nextId = input.nextId;
  for (let index = 0; index < count; index += 1) {
    const placed = placeWormhole(input.placeRng, {
      edge: input.edge,
      planets: input.planets,
      homeworlds: input.homeworlds,
      config: input.config,
    });
    if (!placed || pairs.length >= cap) continue;
    pairs.push({ ...placed, id: `wormhole-${nextId}` });
    nextId += 1;
  }
  return { pairs, nextId };
}
