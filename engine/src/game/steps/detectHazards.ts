import { detectHazards as detectHazardIntel } from "../../events/hazards.js";
import { hazardDetectedMessage, hazardEnteredMessage, hazardGoneMessage, wormholeDetectedMessage } from "../../events/messages.js";
import { boardDistance } from "../../board.js";
import { emit, type TurnContext } from "../context.js";
import { orderedFleets, specOf } from "../fleets.js";

const PLANET_SCAN = 150;

/** Step 31. Hazard and wormhole detection. Fleet fog waits for E7. */
export function scan(ctx: TurnContext): void {
  detectHazards(ctx);
}

export function detectHazards(ctx: TurnContext): void {
  for (const player of [...ctx.state.players].sort((left, right) => left.num - right.num)) {
    if (player.status !== "active") continue;
    const sources = scanSources(ctx, player.num);
    const fleets = orderedFleets(ctx.state)
      .filter((fleet) => fleet.owner === player.num)
      .map((fleet) => ({ id: fleet.id, x: fleet.x, y: fleet.y, wasInside: [] as string[] }));
    const result = detectHazardIntel({
      year: ctx.state.year,
      edge: ctx.state.size.x,
      hazards: ctx.state.hazards,
      sources,
      fleetPositions: fleets,
      intel: {},
    });
    for (const id of result.detected) {
      const hazard = ctx.state.hazards.find((item) => item.id === id);
      if (!hazard) continue;
      const message = hazardDetectedMessage({
        source: sources[0]?.name ?? player.name,
        kindLabel: hazard.kind,
        radius: hazard.radius,
        x: hazard.x,
        y: hazard.y,
      });
      emit(ctx, message.type, [player.num], { hazardId: hazard.id, text: message.text });
    }
    for (const id of result.gone) {
      const message = hazardGoneMessage({ kindLabel: "hazard", x: 0, y: 0 });
      emit(ctx, message.type, [player.num], { hazardId: id, text: message.text });
    }
    for (const entered of result.entered) {
      const hazard = ctx.state.hazards.find((item) => item.id === entered.hazardId);
      const fleet = ctx.state.fleets.find((item) => item.id === entered.fleetId);
      if (!hazard || !fleet) continue;
      const message = hazardEnteredMessage({ fleet: fleet.name, kindLabel: hazard.kind, effectLine: effectLine(hazard.kind) });
      emit(ctx, message.type, [player.num], { fleetId: fleet.id, hazardId: hazard.id, text: message.text });
    }
    for (const pair of ctx.state.wormholes) {
      for (const end of [pair.a, pair.b]) {
        const seen = sources.some((source) => boardDistance(source.x, source.y, end.x, end.y, ctx.state.size.x, ctx.state.size.y) <= source.range);
        if (!seen) continue;
        const message = wormholeDetectedMessage({ source: sources[0]?.name ?? player.name, x: end.x, y: end.y });
        emit(ctx, message.type, [player.num], { wormholeId: pair.id, text: message.text });
        break;
      }
    }
  }
}

function scanSources(ctx: TurnContext, owner: number): { name: string; x: number; y: number; range: number }[] {
  const sources: { name: string; x: number; y: number; range: number }[] = [];
  for (const planet of ctx.state.planets) {
    if (planet.owner !== owner || !planet.scanner) continue;
    sources.push({ name: planet.name, x: planet.x, y: planet.y, range: PLANET_SCAN });
  }
  for (const fleet of ctx.state.fleets) {
    if (fleet.owner !== owner) continue;
    let range = 0;
    for (const token of fleet.tokens) range = Math.max(range, specOf(ctx, token.designId)?.scanRange ?? 0);
    if (range > 0) sources.push({ name: fleet.name, x: fleet.x, y: fleet.y, range });
  }
  return sources;
}

function effectLine(kind: string): string {
  if (kind === "ionicNebula") return "Shields are halved here.";
  if (kind === "methaneCloud") return "Torpedoes do not work here.";
  return "Asteroids can damage ships above warp 4.";
}
