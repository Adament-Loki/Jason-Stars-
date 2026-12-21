import type { QueueItem } from "@jason-stars/contracts";
import { existingHull, legalStarbase } from "../design.js";
import { colonyHull, type OwnPlanet, type World } from "../state/world.js";
import type { StrategicPlan, TurnDraft } from "../types.js";

export function planEconomy(world: World, plan: StrategicPlan, draft: TurnDraft): void {
  const colonyId = colonyDesign(world, draft);
  const scoutId = designId(world, draft, "scout");
  const bomberId = bomberDesign(world, draft);
  const armedId = armedDesign(world, draft);
  const stationId = stationDesign(world, draft);
  const colonies = countHull(world, colonyHull(world));
  const wantColonies = Math.max(1, Math.round((plan.mission.colonize ?? 1) * (plan.preset === "expansionist" ? 6 : plan.preset === "technologist" ? 1 : 2)));
  for (const planet of world.owned) {
    const items = keepProgress(planet, queueFor(world, plan, planet, {
      colonyId,
      scoutId,
      bomberId,
      armedId,
      stationId,
      colonies,
      wantColonies,
    }));
    draft.ops.push({ op: "setQueue", planetId: planet.id, items });
    const leftover = plan.preset === "technologist" || (plan.planet.research ?? 1) >= 1.3;
    draft.ops.push({ op: "setLeftoverToResearch", planetId: planet.id, value: leftover });
  }
}

function queueFor(
  world: World,
  plan: StrategicPlan,
  planet: OwnPlanet,
  ships: { colonyId: string | null; scoutId: string | null; bomberId: string | null; armedId: string | null; stationId: string | null; colonies: number; wantColonies: number },
): QueueItem[] {
  const items: QueueItem[] = [];
  const dock = Boolean(planet.starbase);
  const researchFirst = plan.preset === "technologist";
  pushShips(world, plan, ships, dock, items);
  if (world.installations) {
    const mineTarget = Math.max(planet.mines, Math.round(12 * (plan.planet.mines ?? 1)));
    const factoryTarget = Math.max(planet.factories, Math.round((researchFirst ? 40 : 12) * (plan.planet.factories ?? 1)));
    const germaniumShort = planet.surface.germanium < Math.max(120, planet.factories * 2);
    if (researchFirst) {
      if (germaniumShort || planet.mines < mineTarget) items.push({ kind: "mines", quantity: 16 });
      if (!germaniumShort) items.push({ kind: "factories", quantity: 24 });
      if (dock && (plan.planet.defenses ?? 1) >= 1.2 && planet.defenses < 20) items.push({ kind: "defenses", quantity: 4 });
      if (germaniumShort) {
        items.push({ kind: "autoMines", quantity: 1 });
        items.push({ kind: "autoFactories", quantity: 1 });
      } else {
        items.push({ kind: "autoFactories", quantity: 1 });
        items.push({ kind: "autoMines", quantity: 1 });
      }
    } else {
      if (planet.factories < factoryTarget) items.push({ kind: "factories", quantity: Math.min(8, factoryTarget - planet.factories) });
      if (planet.mines < mineTarget) items.push({ kind: "mines", quantity: Math.min(8, mineTarget - planet.mines) });
      if (dock && (plan.planet.defenses ?? 1) >= 1.2 && planet.defenses < 20) items.push({ kind: "defenses", quantity: 4 });
      items.push({ kind: "autoMines", quantity: 1 });
      items.push({ kind: "autoFactories", quantity: 1 });
    }
  }
  if (!dock && ships.stationId && planet.factories >= 8 && planet.population >= 2000) {
    items.push({ kind: "starbase", designId: ships.stationId, quantity: 1 });
  }
  if (items.length === 0 && dock && ships.scoutId) items.push({ kind: "ship", designId: ships.scoutId, quantity: 1 });
  return items;
}

function pushShips(
  world: World,
  plan: StrategicPlan,
  ships: { colonyId: string | null; scoutId: string | null; bomberId: string | null; armedId: string | null; stationId: string | null; colonies: number; wantColonies: number },
  dock: boolean,
  items: QueueItem[],
): void {
  if (dock && ships.colonies < ships.wantColonies && ships.colonyId && !(plan.preset === "technologist" && world.owned.length >= 5) && !(plan.preset === "militarist" && world.owned.length >= 5)) {
    items.push({ kind: "ship", designId: ships.colonyId, quantity: plan.preset === "expansionist" ? 2 : 1 });
  }
  if (dock && ships.scoutId && countLiveScouts(world) < (plan.preset === "expansionist" ? 4 : plan.preset === "militarist" ? 5 : 3)) {
    items.push({ kind: "ship", designId: ships.scoutId, quantity: 1 });
  }
  if (dock && (plan.preset === "militarist" || (plan.objective.attack ?? 0) >= 1.4)) {
    const bombers = countBombers(world);
    if (ships.armedId && countHull(world, "destroyer") < 3) items.push({ kind: "ship", designId: ships.armedId, quantity: 1 });
    if (ships.bomberId && bombers < 6) items.push({ kind: "ship", designId: ships.bomberId, quantity: 2 });
  }
}

function keepProgress(planet: OwnPlanet, items: QueueItem[]): QueueItem[] {
  return items.map((item) => {
    const previous = planet.queue.find((row) => sameItem(row, item));
    if (!previous?.allocated) return item;
    return { ...item, allocated: { ...previous.allocated } };
  });
}

function sameItem(left: QueueItem, right: QueueItem): boolean {
  if (left.kind !== right.kind) return false;
  if ((left.kind === "ship" || left.kind === "starbase") && (right.kind === "ship" || right.kind === "starbase")) {
    return left.designId === right.designId;
  }
  return true;
}

function colonyDesign(world: World, draft: TurnDraft): string | null {
  const hull = colonyHull(world);
  return createdId(draft, hull) ?? existingHull(world, hull)?.id ?? null;
}

function bomberDesign(world: World, draft: TurnDraft): string | null {
  const existing = world.designs.find((design) => design.hullId === "mini-bomber" && design.slots.some((slot) => slot.partId && world.rules.registry.parts.get(slot.partId)?.category === "Bomb"));
  if (existing) return existing.id;
  return createdId(draft, "mini-bomber");
}

function armedDesign(world: World, draft: TurnDraft): string | null {
  const destroyer = world.designs.find((design) => design.hullId === "destroyer" && design.kind === "ship" && !design.obsolete);
  if (destroyer) return destroyer.id;
  const existing = world.designs.find((design) => design.kind === "ship" && design.slots.some((slot) => slot.partId && ["Beam", "Torpedo"].includes(world.rules.registry.parts.get(slot.partId)?.category ?? "")));
  if (existing) return existing.id;
  return createdId(draft, "destroyer") ?? createdId(draft, "scout");
}

function stationDesign(world: World, draft: TurnDraft): string | null {
  const existing = legalStarbase(world);
  if (existing) return existing.id;
  const created = draft.ops.find((op) => op.op === "createDesign" && op.design.kind === "starbase");
  return created && created.op === "createDesign" ? created.tempId : null;
}

function designId(world: World, draft: TurnDraft, hullId: string): string | null {
  return createdId(draft, hullId) ?? existingHull(world, hullId)?.id ?? null;
}

function createdId(draft: TurnDraft, hullId: string): string | null {
  const created = draft.ops.find((op) => op.op === "createDesign" && op.design.hullId === hullId);
  return created && created.op === "createDesign" ? created.tempId : null;
}

function countHull(world: World, hullId: string): number {
  return world.fleets.reduce((sum, fleet) => {
    return sum + fleet.tokens.reduce((inner, token) => {
      const design = world.designs.find((item) => item.id === token.designId);
      return inner + (design?.hullId === hullId ? token.quantity : 0);
    }, 0);
  }, 0);
}

function countLiveScouts(world: World): number {
  return world.fleets.reduce((sum, fleet) => {
    const scout = fleet.tokens.some((token) => world.designs.find((item) => item.id === token.designId)?.hullId === "scout");
    if (!scout || fleet.fuel <= 0) return sum;
    return sum + 1;
  }, 0);
}

function countBombers(world: World): number {
  return world.fleets.reduce((sum, fleet) => {
    return sum + fleet.tokens.reduce((inner, token) => {
      const design = world.designs.find((item) => item.id === token.designId);
      const bomb = design?.slots.some((slot) => slot.partId && world.rules.registry.parts.get(slot.partId)?.category === "Bomb");
      return inner + (bomb ? token.quantity : 0);
    }, 0);
  }, 0);
}
