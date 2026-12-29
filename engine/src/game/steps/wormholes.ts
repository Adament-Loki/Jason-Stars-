import { WORMHOLE_STABILITIES, type WormholePair, type WormholeStability } from "@jason-stars/contracts";
import { wrapCoordinate } from "../../board.js";
import { placeWormhole } from "../../events/place-hazards.js";
import { defaultEventsConfig } from "../../events/config.js";
import { emit, type TurnContext } from "../context.js";
import { turnRng } from "../fleets.js";
import { spaceOf } from "../space.js";
import { packetMoveNew, decayPackets } from "./packets.js";

/** Step 18. Wormholes jiggle, degrade, and sometimes jump. New packets then move once. */
export function wormholeJiggle(ctx: TurnContext): void {
  const space = spaceOf(ctx).wormhole;
  const rng = turnRng(ctx.state, "wormhole-jiggle");
  const next: WormholePair[] = [];
  for (const pair of [...ctx.state.wormholes].sort((left, right) => left.id.localeCompare(right.id))) {
    const jiggle = space.jiggleDistance;
    const moved: WormholePair = {
      ...pair,
      a: jitter(pair.a, jiggle, ctx.state.size.x, rng),
      b: jitter(pair.b, jiggle, ctx.state.size.x, rng),
      yearsAtPosition: pair.yearsAtPosition + 1,
    };
    const years = space.yearsToDegrade[moved.stability] ?? 0;
    if (years > 0 && moved.yearsAtPosition > years && moved.stability !== "extremelyVolatile") {
      moved.stability = nextStability(moved.stability);
      moved.yearsAtPosition = 0;
    }
    const jump = space.jumpChance[moved.stability] ?? 0;
    if (rng() < jump) {
      const placed = placeWormhole(rng, {
        edge: ctx.state.size.x,
        planets: ctx.state.planets,
        homeworlds: ctx.state.planets.filter((planet) => planet.homeworld),
        config: defaultEventsConfig,
      });
      if (placed) {
        moved.a = placed.a;
        moved.b = placed.b;
        moved.stability = "rockSolid";
        moved.yearsAtPosition = 0;
        emit(ctx, "wormholeMoved", "all", { wormholeId: moved.id });
      }
    }
    next.push(moved);
  }
  ctx.state.wormholes = next;
  packetMoveNew(ctx);
  decayPackets(ctx, true);
}

function jitter(point: { x: number; y: number }, distance: number, edge: number, rng: () => number): { x: number; y: number } {
  const span = Math.max(1, Math.trunc(distance / 2));
  return {
    x: wrapCoordinate(point.x + Math.trunc(rng() * span) - Math.trunc(span / 2), edge),
    y: wrapCoordinate(point.y + Math.trunc(rng() * span) - Math.trunc(span / 2), edge),
  };
}

function nextStability(stability: WormholeStability): WormholeStability {
  const index = WORMHOLE_STABILITIES.indexOf(stability);
  return WORMHOLE_STABILITIES[Math.min(WORMHOLE_STABILITIES.length - 1, index + 1)] ?? stability;
}
