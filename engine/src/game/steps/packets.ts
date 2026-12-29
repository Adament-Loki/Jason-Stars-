import type { MineralPacket, PlanetState } from "@jason-stars/contracts";
import { emit, type TurnContext } from "../context.js";
import { defenseCap, planetHab } from "../formulas/economy.js";
import { distanceBetween, playerByNum, stepToward, turnRng } from "../fleets.js";
import { livesOnStarbases } from "../race-rules.js";
import { planetDriver, spaceOf } from "../space.js";

/** Step 7 and the second half of step 18. */
export function packetMove(ctx: TurnContext): void {
  movePackets(ctx, false);
}

export function packetMoveNew(ctx: TurnContext): void {
  movePackets(ctx, true);
}

export function decayPackets(ctx: TurnContext, builtThisTurn: boolean): void {
  for (const packet of ctx.state.packets) {
    if ((packet.launchedYear === ctx.state.year) !== builtThisTurn) continue;
    decayPacket(ctx, packet, 1);
  }
  ctx.state.packets = ctx.state.packets.filter((packet) => packet.cargo.i + packet.cargo.b + packet.cargo.g > 0);
}

function movePackets(ctx: TurnContext, builtThisTurn: boolean): void {
  const next: MineralPacket[] = [];
  for (const packet of [...ctx.state.packets].sort((left, right) => left.id.localeCompare(right.id))) {
    if ((packet.launchedYear === ctx.state.year) !== builtThisTurn) {
      next.push(packet);
      continue;
    }
    const target = ctx.state.planets.find((planet) => planet.id === packet.destPlanetId);
    if (!target) continue;
    let dist = packet.warp * packet.warp;
    if (builtThisTurn) dist /= 2;
    const total = distanceBetween(ctx.state, packet.x, packet.y, target.x, target.y);
    if (dist < total && total - dist < 1) dist = Math.ceil(total);
    const travel = Math.min(total, dist);
    if (travel >= total - 1e-6) {
      decayPacket(ctx, packet, packet.warp <= 0 ? 1 : Math.min(1, travel / Math.max(1, packet.warp * packet.warp)));
      if (packet.cargo.i + packet.cargo.b + packet.cargo.g <= 0) continue;
      landPacket(ctx, packet, target);
    } else {
      const point = stepToward(ctx.state, { x: packet.x, y: packet.y }, { x: target.x, y: target.y }, travel);
      packet.x = point.x;
      packet.y = point.y;
      next.push(packet);
    }
  }
  ctx.state.packets = next;
}

function decayPacket(ctx: TurnContext, packet: MineralPacket, fraction: number): void {
  const space = spaceOf(ctx);
  const over = Math.min(space.packet.maxOverwarp, Math.max(0, packet.warp - packet.driverWarp));
  if (over <= 0) return;
  const rate = (space.packet.decayRate[over as 1 | 2 | 3] ?? 0) * fraction;
  if (rate <= 0) return;
  for (const key of ["i", "b", "g"] as const) {
    const mineral = packet.cargo[key];
    if (mineral <= 0) continue;
    const loss = Math.max(Math.trunc(rate * mineral), space.packet.minDecay);
    packet.cargo[key] = Math.max(0, mineral - loss);
  }
}

function landPacket(ctx: TurnContext, packet: MineralPacket, planet: PlanetState): void {
  const owner = planet.owner === null ? undefined : playerByNum(ctx.state, planet.owner);
  const driver = planet.owner === null ? null : planetDriver(ctx, planet.id);
  const receiver = driver === null ? 0 : driver * driver;
  const power = packet.warp * packet.warp;
  const caught = power <= 0 ? 0 : Math.min(1000, Math.trunc((receiver * 1000) / power));
  const total = packet.cargo.i + packet.cargo.b + packet.cargo.g;
  if (planet.owner !== null && caught < 1000 && owner && !livesOnStarbases(owner)) {
    const raw = Math.trunc(((power - receiver) * total) / spaceOf(ctx).packet.damageDivisor);
    const coverage = defenseCoverage(ctx, planet, owner);
    const strength = Math.max(0, Math.trunc(raw * (1 - coverage)));
    const killed = Math.min(planet.population, Math.max(Math.trunc((planet.population * strength) / 1000), strength) * 100);
    const wrecked = Math.min(planet.defenses, Math.max(Math.trunc((planet.defenses * strength) / 1000), Math.trunc(strength / 20)));
    planet.population = Math.max(0, planet.population - killed);
    planet.defenses = Math.max(0, planet.defenses - wrecked);
    emit(ctx, "packetHit", [planet.owner, packet.owner], { packetId: packet.id, planetId: planet.id, killed, defenses: wrecked });
    if (planet.population <= 0) {
      planet.owner = null;
      planet.starbase = null;
      planet.population = 0;
    }
  } else if (planet.owner !== null) {
    emit(ctx, "packetCaught", [planet.owner, packet.owner], { packetId: packet.id, planetId: planet.id });
  }
  const keep = caught + Math.trunc((1000 - caught) / 9);
  planet.surface.ironium += Math.trunc((packet.cargo.i * keep) / 1000);
  planet.surface.boranium += Math.trunc((packet.cargo.b * keep) / 1000);
  planet.surface.germanium += Math.trunc((packet.cargo.g * keep) / 1000);
  void turnRng;
}

function defenseCoverage(ctx: TurnContext, planet: PlanetState, defender: NonNullable<ReturnType<typeof playerByNum>>): number {
  const economy = ctx.rules.gameConfig.economy;
  const cap = defenseCap(Math.max(0, planetHab(defender, planet)), economy);
  const count = Math.max(0, Math.min(cap, planet.defenses));
  const part = ctx.rules.registry.parts.get("laser-battery");
  const coverage = typeof part?.stats.defenseCoverage === "number" ? part.stats.defenseCoverage : economy.basicDefenseCoverage;
  let blocked = 1;
  const stay = 1 - coverage / 100;
  for (let index = 0; index < count; index += 1) blocked *= stay;
  return 1 - blocked;
}

export function launchPacket(
  ctx: TurnContext,
  planet: PlanetState,
  owner: number,
  mix: "ironium" | "boranium" | "germanium" | "mixed",
  quantity: number,
): boolean {
  const driver = planetDriver(ctx, planet.id);
  const target = planet.packetTarget;
  if (driver === null || !target) return false;
  const dest = ctx.state.planets.find((item) => item.id === target.planetId);
  if (!dest) return false;
  const cargo = takeMinerals(planet, mix, quantity);
  if (cargo.i + cargo.b + cargo.g <= 0) return false;
  const id = `p${ctx.state.nextId.packet}`;
  ctx.state.nextId.packet += 1;
  ctx.state.packets.push({
    id,
    owner,
    x: planet.x,
    y: planet.y,
    destPlanetId: dest.id,
    warp: Math.max(1, target.warp),
    driverWarp: driver,
    cargo,
    launchedYear: ctx.state.year,
  });
  emit(ctx, "packetLaunched", [owner], { packetId: id, planetId: planet.id, destPlanetId: dest.id });
  return true;
}

function takeMinerals(planet: PlanetState, mix: "ironium" | "boranium" | "germanium" | "mixed", quantity: number): { i: number; b: number; g: number } {
  const cargo = { i: 0, b: 0, g: 0 };
  if (mix === "ironium") cargo.i = Math.min(quantity, planet.surface.ironium);
  else if (mix === "boranium") cargo.b = Math.min(quantity, planet.surface.boranium);
  else if (mix === "germanium") cargo.g = Math.min(quantity, planet.surface.germanium);
  else {
    const each = Math.trunc(quantity / 3);
    cargo.i = Math.min(each, planet.surface.ironium);
    cargo.b = Math.min(each, planet.surface.boranium);
    cargo.g = Math.min(quantity - cargo.i - cargo.b, planet.surface.germanium);
  }
  planet.surface.ironium -= cargo.i;
  planet.surface.boranium -= cargo.b;
  planet.surface.germanium -= cargo.g;
  return cargo;
}
