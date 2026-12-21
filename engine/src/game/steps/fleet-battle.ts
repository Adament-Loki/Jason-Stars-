import type { BattleRecord, FleetState, GameState } from "@jason-stars/contracts";
import { runBattle, wouldFight } from "../../battle/run.js";
import { emit, type TurnContext } from "../context.js";
import { catalogFromRegistry } from "../battle-catalog.js";
import { battleSetup, locationsOf } from "../combat.js";
import { clampCargo, clampFuel, dropEmptyFleets } from "../fleets.js";
import { scannersCover } from "../scan.js";

/** Step 21. Fight co-located hostile fleets and starbases, then apply the record. */
export function fleetBattle(ctx: TurnContext): void {
  const catalog = catalogFromRegistry(ctx.rules.registry);
  for (const location of locationsOf(ctx.state)) {
    if (location.fleets.length === 0 && !location.planet?.starbase) continue;
    const setup = battleSetup(ctx.state, location);
    if (setup.players.length < 2 && !setup.starbase) continue;
    const preview = wouldFight(setup, undefined, catalog);
    if (!preview.fight) continue;
    const record = runBattle(setup, undefined, catalog);
    applyBattle(ctx, location.id, location.x, location.y, location.planet?.id ?? null, record);
  }
  dropEmptyFleets(ctx.state);
}

function applyBattle(
  ctx: TurnContext,
  locationId: string,
  x: number,
  y: number,
  planetId: string | null,
  record: BattleRecord,
): void {
  const retreated = new Set<number>();
  for (const round of record.rounds.log) {
    for (const event of round.events) {
      if (event.type === "retreated") retreated.add(event.token);
    }
  }
  const survivors = new Map(record.result.survivors.map((row) => [row.token, row]));
  const remaining = new Map<string, { quantity: number; damagedQuantity: number; damagePerShip: number }>();
  for (const token of record.tokens) {
    const left = survivors.get(token.id);
    const kept = left
      ? { quantity: left.quantity, damagedQuantity: left.quantityDamaged, damagePerShip: left.damagePerShip }
      : retreated.has(token.id)
        ? { quantity: token.quantity, damagedQuantity: token.quantityDamaged, damagePerShip: token.damagePerShip }
        : { quantity: 0, damagedQuantity: 0, damagePerShip: 0 };
    if (token.isStarbase) {
      applyStarbase(ctx.state, planetId, kept);
      continue;
    }
    remaining.set(`${token.fleetId}:${token.designId}`, kept);
  }
  for (const excluded of record.excluded ?? []) {
    const key = `${excluded.fleetId}:${excluded.designId}`;
    const current = remaining.get(key) ?? { quantity: 0, damagedQuantity: 0, damagePerShip: 0 };
    remaining.set(key, { ...current, quantity: current.quantity + excluded.quantity });
  }
  const fought = new Set(record.tokens.filter((token) => !token.isStarbase).map((token) => token.fleetId));
  for (const excluded of record.excluded ?? []) fought.add(excluded.fleetId);
  for (const fleet of ctx.state.fleets) {
    if (!fought.has(fleet.id)) continue;
    fleet.tokens = fleet.tokens.flatMap((token) => {
      const kept = remaining.get(`${fleet.id}:${token.designId}`);
      if (!kept || kept.quantity <= 0) return [];
      return [{
        designId: token.designId,
        quantity: kept.quantity,
        damagedQuantity: Math.min(kept.quantity, kept.damagedQuantity),
        damagePerShip: kept.damagePerShip,
      }];
    });
    clampFuel(ctx, fleet);
    clampCargo(ctx, fleet);
  }
  applyCargoLost(ctx.state, fought, record);
  applySalvage(ctx, planetId, x, y, record);
  const participants = [...new Set(record.players.filter((player) => player.participant).map((player) => player.num))];
  const scanners = ctx.state.players
    .filter((player) => player.status === "active" && !participants.includes(player.num))
    .filter((player) => scannersCover(ctx.state, ctx.rules, ctx.specs, player.num, x, y))
    .map((player) => player.num);
  const audiences = [...new Set([...participants, ...scanners])].sort((a, b) => a - b);
  const id = `b${ctx.state.nextId.battle}`;
  ctx.state.nextId.battle += 1;
  ctx.state.battles.push({ id, year: ctx.state.year, locationId, audiences, record });
  for (const player of ctx.state.players) {
    if (!participants.includes(player.num)) continue;
    for (const token of record.tokens) {
      const design = ctx.state.designs.find((item) => item.id === token.designId);
      if (!design || design.empireId === String(player.num)) continue;
      player.intel.designs[design.id] = {
        id: design.id,
        owner: Number(design.empireId),
        name: design.name,
        hullId: design.hullId,
        slots: design.slots.map((slot) => ({ slotIndex: slot.slotIndex, partId: slot.partId, quantity: slot.quantity })),
      };
    }
  }
  emit(ctx, "battle", audiences, { battleId: id, locationId, endReason: record.result.endReason, summaryOnly: scanners });
}

function applyStarbase(
  state: GameState,
  planetId: string | null,
  kept: { quantity: number; damagePerShip: number },
): void {
  if (!planetId) return;
  const planet = state.planets.find((item) => item.id === planetId);
  if (!planet?.starbase) return;
  if (kept.quantity <= 0) planet.starbase = null;
  else planet.starbase = { designId: planet.starbase.designId, damage: kept.damagePerShip };
}

function applyCargoLost(state: GameState, fought: ReadonlySet<string>, record: BattleRecord): void {
  for (const [ownerText, lost] of Object.entries(record.result.cargoLost)) {
    const owner = Number(ownerText);
    let ironium = lost.ironium;
    let boranium = lost.boranium;
    let germanium = lost.germanium;
    let colonists = lost.colonists;
    const fleets = state.fleets.filter((fleet) => fleet.owner === owner && fought.has(fleet.id)).sort((a, b) => a.id.localeCompare(b.id));
    for (const fleet of fleets) {
      ironium = take(fleet, "ironium", ironium);
      boranium = take(fleet, "boranium", boranium);
      germanium = take(fleet, "germanium", germanium);
      colonists = take(fleet, "colonists", colonists);
    }
  }
}

function take(fleet: FleetState, key: "ironium" | "boranium" | "germanium" | "colonists", amount: number): number {
  const moved = Math.min(fleet.cargo[key], Math.max(0, amount));
  fleet.cargo[key] -= moved;
  return amount - moved;
}

function applySalvage(
  ctx: TurnContext,
  planetId: string | null,
  x: number,
  y: number,
  record: BattleRecord,
): void {
  const salvage = record.result.salvage;
  const ironium = Math.trunc(salvage.ironium);
  const boranium = Math.trunc(salvage.boranium);
  const germanium = Math.trunc(salvage.germanium);
  if (ironium <= 0 && boranium <= 0 && germanium <= 0) return;
  if (salvage.depositedOnPlanet && planetId) {
    const planet = ctx.state.planets.find((item) => item.id === planetId);
    if (!planet) return;
    planet.surface.ironium += ironium;
    planet.surface.boranium += boranium;
    planet.surface.germanium += germanium;
    return;
  }
  const id = `s${ctx.state.nextId.salvage}`;
  ctx.state.nextId.salvage += 1;
  ctx.state.salvage.push({
    id,
    owner: 0,
    x,
    y,
    cargo: { i: ironium, b: boranium, g: germanium },
    createdYear: ctx.state.year,
  });
}
