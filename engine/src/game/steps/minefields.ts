import type { FleetState, Minefield } from "@jason-stars/contracts";
import { emit, type TurnContext } from "../context.js";
import { isEnemy } from "../combat.js";
import {
  designById,
  dropEmptyFleets,
  ensureWaypoint,
  orderedFleets,
  playerByNum,
  specOf,
} from "../fleets.js";
import { canDetonateMines, canLayMineKind, mineLayFactor, sdMineDecay } from "../race-rules.js";
import {
  applyMineDamage,
  designMineKind,
  dropSalvage,
  fleetMineSweep,
  mineDamage,
  mineProfile,
  mineRadius,
  spaceOf,
  starbaseMineSweep,
} from "../space.js";
import { boardDistance } from "../../board.js";

/** Step 12. Detonating standard fields damage every fleet inside. */
export function detonateMines(ctx: TurnContext): void {
  for (const field of [...ctx.state.minefields].sort((left, right) => left.id.localeCompare(right.id))) {
    if (!field.detonating) continue;
    const owner = playerByNum(ctx.state, field.owner);
    if (!owner || !canDetonateMines(owner) || !mineProfile(spaceOf(ctx), field.kind).canDetonate) {
      field.detonating = false;
      continue;
    }
    const radius = mineRadius(field.mines);
    for (const fleet of orderedFleets(ctx.state)) {
      if (boardDistance(fleet.x, fleet.y, field.x, field.y, ctx.state.size.x, ctx.state.size.y) > radius) continue;
      const damage = mineDamage(ctx, fleet, field);
      const lost = applyMineDamage(ctx, fleet, damage);
      if (damage > 0) {
        emit(ctx, "mineHit", [fleet.owner, field.owner], { fleetId: fleet.id, minefieldId: field.id, damage, shipsLost: lost, detonated: true });
      }
      if (lost > 0) {
        dropSalvage(ctx, fleet.owner, fleet.x, fleet.y, {
          ironium: fleet.cargo.ironium,
          boranium: fleet.cargo.boranium,
          germanium: fleet.cargo.germanium,
        });
      }
    }
  }
  dropEmptyFleets(ctx.state);
  ctx.state.minefields = ctx.state.minefields.filter((field) => field.mines > 0);
}

/** Step 25. Minefields decay, then stopped minelayers add mines. */
export function decayMines(ctx: TurnContext): void {
  const space = spaceOf(ctx);
  for (const field of ctx.state.minefields) {
    const owner = playerByNum(ctx.state, field.owner);
    if (!owner) continue;
    const planets = ctx.state.planets.filter(
      (planet) => boardDistance(planet.x, planet.y, field.x, field.y, ctx.state.size.x, ctx.state.size.y) <= mineRadius(field.mines),
    ).length;
    let rate = space.minefield.baseDecay + (sdMineDecay(owner) ? space.minefield.sdPlanetDecay : space.minefield.planetDecay) * planets;
    if (field.detonating) rate += space.minefield.detonateDecay;
    if (sdMineDecay(owner)) rate *= space.minefield.sdDecayFactor;
    rate = Math.min(rate, space.minefield.maxDecay);
    const profile = mineProfile(space, field.kind);
    const decayed = Math.max(profile.minDecay, Math.round(field.mines * rate));
    field.mines = Math.max(0, field.mines - decayed);
  }
  ctx.state.minefields = ctx.state.minefields.filter((field) => field.mines > 0);
  fleetLayMines(ctx);
}

function fleetLayMines(ctx: TurnContext): void {
  for (const fleet of orderedFleets(ctx.state)) {
    const waypoint = ensureWaypoint(fleet);
    if (waypoint.task.kind !== "layMines") continue;
    const player = playerByNum(ctx.state, fleet.owner);
    if (!player) continue;
    const laid = minesLaid(ctx, fleet, player.num);
    if (laid.mines <= 0 || !laid.kind || !canLayMineKind(player, laid.kind)) {
      emit(ctx, "minesLaidFailed", [fleet.owner], { fleetId: fleet.id });
      continue;
    }
    let mines = laid.mines;
    if (fleet.waypoints.length > 1) mines = Math.trunc(mines * spaceOf(ctx).minefield.moveLayFactor);
    mines = Math.trunc(mines * mineLayFactor(player));
    if (mines <= 0) continue;
    const existing = ctx.state.minefields.find(
      (field) => field.owner === fleet.owner && field.kind === laid.kind && boardDistance(field.x, field.y, fleet.x, fleet.y, ctx.state.size.x, ctx.state.size.y) <= mineRadius(field.mines),
    );
    if (existing) existing.mines += mines;
    else {
      const id = `m${ctx.state.nextId.minefield}`;
      ctx.state.nextId.minefield += 1;
      const field: Minefield = { id, owner: fleet.owner, kind: laid.kind, x: fleet.x, y: fleet.y, mines, detonating: false };
      ctx.state.minefields.push(field);
    }
    emit(ctx, "minesLaid", [fleet.owner], { fleetId: fleet.id, mines, kind: laid.kind });
    if (waypoint.task.years !== "indefinite" && waypoint.task.years > 0) {
      waypoint.task = { kind: "layMines", years: waypoint.task.years - 1 };
      if (waypoint.task.years === 0) waypoint.task = { kind: "none" };
    }
  }
}

function minesLaid(ctx: TurnContext, fleet: FleetState, owner: number): { mines: number; kind: Minefield["kind"] | null } {
  let mines = 0;
  let kind: Minefield["kind"] | null = null;
  for (const token of fleet.tokens) {
    const rate = specOf(ctx, token.designId)?.utility.mineLaying ?? 0;
    if (rate <= 0) continue;
    mines += rate * token.quantity;
    const tokenKind = designMineKind(ctx, token.designId);
    if (tokenKind === "heavy") kind = "heavy";
    else if (tokenKind === "speedTrap" && kind !== "heavy") kind = "speedTrap";
    else if (tokenKind === "standard" && kind === null) kind = "standard";
  }
  void owner;
  void designById;
  return { mines, kind };
}

/** Step 27. Armed ships and starbases sweep enemy minefields they sit in. */
export function fleetSweepMines(ctx: TurnContext): void {
  for (const fleet of orderedFleets(ctx.state)) {
    const sweep = fleetMineSweep(ctx, fleet);
    if (sweep <= 0) continue;
    sweepAt(ctx, fleet.owner, fleet.x, fleet.y, sweep, fleet.id);
  }
  for (const planet of [...ctx.state.planets].sort((left, right) => left.id.localeCompare(right.id))) {
    if (!planet.starbase || planet.owner === null) continue;
    const sweep = starbaseMineSweep(ctx, planet.starbase.designId);
    if (sweep <= 0) continue;
    sweepAt(ctx, planet.owner, planet.x, planet.y, sweep, planet.id);
  }
  ctx.state.minefields = ctx.state.minefields.filter((field) => field.mines > 10);
}

function sweepAt(ctx: TurnContext, owner: number, x: number, y: number, sweep: number, sourceId: string): void {
  for (const field of ctx.state.minefields) {
    if (!isEnemy(ctx.state, owner, field.owner)) continue;
    const radius = mineRadius(field.mines);
    const dist = boardDistance(x, y, field.x, field.y, ctx.state.size.x, ctx.state.size.y);
    if (dist > radius) continue;
    const edge = radius - dist;
    const sweepable = field.mines - Math.ceil((radius - edge) * (radius - edge));
    const factor = mineProfile(spaceOf(ctx), field.kind).sweepFactor;
    const removed = Math.min(Math.max(0, sweepable), Math.trunc(sweep * factor));
    if (removed <= 0) continue;
    field.mines -= removed;
    emit(ctx, "minesSwept", [owner, field.owner], { sourceId, minefieldId: field.id, mines: removed });
  }
}
