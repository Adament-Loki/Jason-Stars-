import type { FleetState, GameSpace, GameState, Minefield, PlayerState } from "@jason-stars/contracts";
import { boardDistance, wrapCoordinate } from "../board.js";
import { designById, playerByNum, specOf, travelEngines, turnRng } from "./fleets.js";
import { relationOf } from "./combat.js";
import { mineSafeWarpBonus } from "./race-rules.js";
import type { TurnContext } from "./context.js";

export function spaceOf(ctx: TurnContext): GameSpace {
  return ctx.rules.gameConfig.space;
}

export function mineRadius(mines: number): number {
  return Math.sqrt(Math.max(0, mines));
}

export function mineProfile(space: GameSpace, kind: Minefield["kind"]) {
  if (kind === "heavy") return space.minefield.heavy;
  if (kind === "speedTrap") return space.minefield.speedTrap;
  return space.minefield.standard;
}

export function friendlyMine(state: GameState, fleetOwner: number, mineOwner: number): boolean {
  return relationOf(state, fleetOwner, mineOwner) === "friend";
}

export function fleetEngineCount(ctx: TurnContext, fleet: FleetState): number {
  let engines = 0;
  for (const token of fleet.tokens) {
    const count = travelEngines(ctx, token.designId).length;
    engines += Math.max(1, count) * token.quantity;
  }
  return engines;
}

export function fleetHasRamScoop(ctx: TurnContext, fleet: FleetState): boolean {
  for (const token of fleet.tokens) {
    if (travelEngines(ctx, token.designId).some((part) => typeof part.stats.freeSpeed === "number" && part.stats.freeSpeed > 1)) {
      return true;
    }
  }
  return false;
}

export function fleetMineSweep(ctx: TurnContext, fleet: FleetState): number {
  let sweep = 0;
  for (const token of fleet.tokens) {
    const spec = specOf(ctx, token.designId);
    if (!spec) continue;
    for (const weapon of spec.weapons) sweep += weapon.power * weapon.qty * token.quantity;
  }
  return sweep;
}

export function starbaseMineSweep(ctx: TurnContext, designId: string): number {
  const spec = specOf(ctx, designId);
  if (!spec) return 0;
  return spec.weapons.reduce((sum, weapon) => sum + weapon.power * weapon.qty, 0);
}

export function mineDamage(ctx: TurnContext, fleet: FleetState, field: Minefield): number {
  const profile = mineProfile(spaceOf(ctx), field.kind);
  const ram = fleetHasRamScoop(ctx, fleet);
  const perEngine = ram ? profile.damagePerEngineRam : profile.damagePerEngine;
  const minimum = ram ? profile.minDamageRam : profile.minDamage;
  if (perEngine <= 0) return 0;
  const ships = fleet.tokens.reduce((sum, token) => sum + token.quantity, 0);
  const engines = fleetEngineCount(ctx, fleet);
  const raw = perEngine * engines;
  if (ships < 5) return Math.max(raw, minimum);
  return raw;
}

export function applyMineDamage(ctx: TurnContext, fleet: FleetState, damage: number): number {
  if (damage <= 0) return 0;
  let left = damage;
  let lost = 0;
  for (const token of fleet.tokens) {
    if (left <= 0) break;
    const spec = specOf(ctx, token.designId);
    const shields = (spec?.shield ?? 0) * token.quantity;
    const armorHit = left - Math.min(shields, Math.trunc(left / 2));
    left = 0;
    const armor = Math.max(1, spec?.armor ?? 1);
    const stack = armorHit + token.damagePerShip * token.damagedQuantity;
    const perShip = token.quantity > 0 ? stack / token.quantity : 0;
    if (perShip > armor) {
      lost += token.quantity;
      token.quantity = 0;
      token.damagedQuantity = 0;
      token.damagePerShip = 0;
      continue;
    }
    token.damagePerShip = Math.floor(perShip);
    token.damagedQuantity = token.quantity;
  }
  fleet.tokens = fleet.tokens.filter((token) => token.quantity > 0);
  return lost;
}

export function reduceMinesOnHit(field: Minefield): void {
  let removed = Math.trunc(field.mines / 20);
  if (removed > 50) removed = Math.max(50, Math.trunc(field.mines / 100));
  else if (removed < 10) removed = 10;
  field.mines = Math.max(0, field.mines - removed);
}

export function dropSalvage(ctx: TurnContext, owner: number, x: number, y: number, cargo: { ironium: number; boranium: number; germanium: number }): void {
  if (cargo.ironium + cargo.boranium + cargo.germanium <= 0) return;
  const planet = ctx.state.planets.find((item) => item.x === x && item.y === y);
  if (planet) {
    planet.surface.ironium += cargo.ironium;
    planet.surface.boranium += cargo.boranium;
    planet.surface.germanium += cargo.germanium;
    return;
  }
  const existing = ctx.state.salvage.find((item) => item.owner === owner && item.x === x && item.y === y);
  if (existing) {
    existing.cargo.i += cargo.ironium;
    existing.cargo.b += cargo.boranium;
    existing.cargo.g += cargo.germanium;
    return;
  }
  const id = `s${ctx.state.nextId.salvage}`;
  ctx.state.nextId.salvage += 1;
  ctx.state.salvage.push({
    id,
    owner,
    x,
    y,
    cargo: { i: cargo.ironium, b: cargo.boranium, g: cargo.germanium },
    createdYear: ctx.state.year,
  });
}

export function hitMinefields(
  ctx: TurnContext,
  fleet: FleetState,
  from: { x: number; y: number },
  to: { x: number; y: number },
  warp: number,
  travel: number,
): { x: number; y: number; stopped: boolean } {
  const player = playerByNum(ctx.state, fleet.owner);
  const bonus = player ? mineSafeWarpBonus(player) : 0;
  if (warp <= 3 + bonus || travel <= 0) return { x: to.x, y: to.y, stopped: false };
  const fields = [...ctx.state.minefields]
    .filter((field) => field.mines > 0 && !friendlyMine(ctx.state, fleet.owner, field.owner))
    .sort((left, right) => left.id.localeCompare(right.id));
  const rng = turnRng(ctx.state, `mine:${fleet.id}`);
  let hitAt = travel;
  let hit: Minefield | undefined;
  for (const field of fields) {
    const profile = mineProfile(spaceOf(ctx), field.kind);
    const unsafe = warp - (profile.safeWarp + bonus);
    if (unsafe <= 0) continue;
    const inside = chordLength(from, to, field, ctx.state.size.x);
    if (inside <= 0) continue;
    const chance = profile.perLyChance * unsafe;
    const steps = Math.max(1, Math.ceil(inside));
    for (let step = 0; step < steps; step += 1) {
      if (rng() < chance) {
        const along = Math.min(travel, step);
        if (along < hitAt) {
          hitAt = along;
          hit = field;
        }
        break;
      }
    }
  }
  if (!hit) return { x: to.x, y: to.y, stopped: false };
  const point = pointAlong(ctx.state, from, to, hitAt);
  fleet.x = point.x;
  fleet.y = point.y;
  const damage = mineDamage(ctx, fleet, hit);
  const lost = applyMineDamage(ctx, fleet, damage);
  reduceMinesOnHit(hit);
  if (lost > 0) {
    dropSalvage(ctx, fleet.owner, fleet.x, fleet.y, {
      ironium: fleet.cargo.ironium,
      boranium: fleet.cargo.boranium,
      germanium: fleet.cargo.germanium,
    });
  }
  emitMine(ctx, fleet, hit, damage, lost);
  if (hit.kind === "speedTrap") {
    const next = fleet.waypoints[1];
    if (next && next.warp !== "stargate") next.warp = Math.min(next.warp, mineProfile(spaceOf(ctx), "speedTrap").safeWarp);
  }
  return { x: point.x, y: point.y, stopped: true };
}

function emitMine(ctx: TurnContext, fleet: FleetState, field: Minefield, damage: number, lost: number): void {
  ctx.events.push({
    seq: ctx.events.length + 1,
    year: ctx.state.year,
    type: "mineHit",
    audience: field.owner === fleet.owner ? [fleet.owner] : [fleet.owner, field.owner],
    payload: { fleetId: fleet.id, minefieldId: field.id, damage, shipsLost: lost, x: fleet.x, y: fleet.y },
  });
}

function chordLength(from: { x: number; y: number }, to: { x: number; y: number }, field: Minefield, edge: number): number {
  const radius = mineRadius(field.mines);
  const dx = wrapDeltaLocal(to.x - from.x, edge);
  const dy = wrapDeltaLocal(to.y - from.y, edge);
  const cx = wrapDeltaLocal(field.x - from.x, edge);
  const cy = wrapDeltaLocal(field.y - from.y, edge);
  const span = Math.hypot(dx, dy);
  if (span === 0) return boardDistance(from.x, from.y, field.x, field.y, edge, edge) <= radius ? 0 : 0;
  const quadA = span * span;
  const quadB = -2 * (dx * cx + dy * cy);
  const quadC = cx * cx + cy * cy - radius * radius;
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

function pointAlong(state: GameState, from: { x: number; y: number }, to: { x: number; y: number }, distance: number): { x: number; y: number } {
  const dx = wrapDeltaLocal(to.x - from.x, state.size.x);
  const dy = wrapDeltaLocal(to.y - from.y, state.size.y);
  const span = Math.hypot(dx, dy);
  if (span <= 0 || distance >= span) return { x: to.x, y: to.y };
  const scale = distance / span;
  return {
    x: wrapCoordinate(Math.round(from.x + dx * scale), state.size.x),
    y: wrapCoordinate(Math.round(from.y + dy * scale), state.size.y),
  };
}

function wrapDeltaLocal(delta: number, edge: number): number {
  let value = delta;
  if (value > edge / 2) value -= edge;
  if (value < -edge / 2) value += edge;
  return value;
}

export function designMineKind(ctx: TurnContext, designId: string): Minefield["kind"] | null {
  const design = designById(ctx.state, designId);
  if (!design) return null;
  const hull = ctx.rules.registry.hulls.get(design.hullId) ?? ctx.rules.registry.parts.get(design.hullId);
  if (!hull) return null;
  let kind: Minefield["kind"] | null = null;
  for (const slot of design.slots) {
    if (!slot.partId || slot.quantity <= 0) continue;
    const part = ctx.rules.registry.parts.get(slot.partId);
    const raw = part?.stats.minefieldType;
    if (raw === "Heavy") kind = "heavy";
    else if (raw === "SpeedBump") kind = kind === "heavy" ? kind : "speedTrap";
    else if (raw === "Standard" && kind === null) kind = "standard";
  }
  return kind;
}

export function planetGate(ctx: TurnContext, planetId: string): { mass: number; range: number } | null {
  const planet = ctx.state.planets.find((item) => item.id === planetId);
  if (!planet?.starbase) return null;
  const spec = specOf(ctx, planet.starbase.designId);
  if (!spec || spec.utility.stargateSafeMass === null || spec.utility.stargateSafeRange === null) return null;
  return { mass: spec.utility.stargateSafeMass, range: spec.utility.stargateSafeRange };
}

export function planetDriver(ctx: TurnContext, planetId: string): number | null {
  const planet = ctx.state.planets.find((item) => item.id === planetId);
  if (!planet?.starbase) return null;
  return specOf(ctx, planet.starbase.designId)?.utility.massDriverSpeed ?? null;
}

export function raceCentre(player: PlayerState): { grav: number; temp: number; rad: number; immune: [boolean, boolean, boolean] } {
  const lo = triple(player.raceSpec.habLo);
  const hi = triple(player.raceSpec.habHi);
  const immune = flags(player.raceSpec.immune);
  return {
    grav: Math.trunc((hi[0] - lo[0]) / 2) + lo[0],
    temp: Math.trunc((hi[1] - lo[1]) / 2) + lo[1],
    rad: Math.trunc((hi[2] - lo[2]) / 2) + lo[2],
    immune,
  };
}

function triple(value: unknown): [number, number, number] {
  if (!Array.isArray(value) || value.length < 3) return [0, 0, 0];
  return [num(value[0]), num(value[1]), num(value[2])];
}

function flags(value: unknown): [boolean, boolean, boolean] {
  if (!Array.isArray(value) || value.length < 3) return [false, false, false];
  return [value[0] === true, value[1] === true, value[2] === true];
}

function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
