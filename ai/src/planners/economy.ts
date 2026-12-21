import type { QueueItem } from "@jason-stars/contracts";
import { existingHull } from "../design.js";
import { colonyHull, type OwnPlanet, type World } from "../state/world.js";
import type { StrategicPlan, TurnDraft } from "../types.js";

export function planEconomy(world: World, plan: StrategicPlan, draft: TurnDraft): void {
  const colonyId = colonyDesign(world, draft);
  const scoutId = designId(world, "scout");
  const bomberId = bomberDesign(world, draft);
  const armedId = armedDesign(world, draft);
  const colonies = countHull(world, colonyHull(world));
  const wantColonies = Math.max(1, Math.round((plan.mission.colonize ?? 1) * (plan.preset === "expansionist" ? 6 : plan.preset === "technologist" ? 1 : 2)));
  for (const planet of world.owned) {
    const items = queueFor(world, plan, planet, {
      colonyId,
      scoutId,
      bomberId,
      armedId,
      colonies,
      wantColonies,
    });
    draft.ops.push({ op: "setQueue", planetId: planet.id, items });
    const leftover = (plan.planet.research ?? 1) >= 1.3 || plan.preset === "technologist";
    draft.ops.push({ op: "setLeftoverToResearch", planetId: planet.id, value: leftover });
  }
}

function queueFor(
  world: World,
  plan: StrategicPlan,
  planet: OwnPlanet,
  ships: { colonyId: string | null; scoutId: string | null; bomberId: string | null; armedId: string | null; colonies: number; wantColonies: number },
): QueueItem[] {
  const items: QueueItem[] = [];
  if (ships.colonies < ships.wantColonies && ships.colonyId && !(plan.preset === "technologist" && world.owned.length >= 3)) {
    items.push({ kind: "ship", designId: ships.colonyId, quantity: plan.preset === "expansionist" ? 2 : 1 });
  }
  if (ships.scoutId && countHull(world, "scout") < (plan.preset === "expansionist" ? 4 : 3)) {
    items.push({ kind: "ship", designId: ships.scoutId, quantity: 1 });
  }
  if (plan.preset === "militarist" || (plan.objective.attack ?? 0) >= 1.4) {
    if (ships.bomberId) items.push({ kind: "ship", designId: ships.bomberId, quantity: 2 });
    else if (ships.armedId) items.push({ kind: "ship", designId: ships.armedId, quantity: 1 });
  }
  if (world.installations) {
    const mineTarget = Math.max(planet.mines, Math.round(12 * (plan.planet.mines ?? 1)));
    const factoryTarget = Math.max(planet.factories, Math.round(12 * (plan.planet.factories ?? 1)));
    if (planet.mines < mineTarget) items.push({ kind: "mines", quantity: Math.min(8, mineTarget - planet.mines) });
    if (planet.factories < factoryTarget) items.push({ kind: "factories", quantity: Math.min(8, factoryTarget - planet.factories) });
    if ((plan.planet.defenses ?? 1) >= 1.2 && planet.defenses < 20) items.push({ kind: "defenses", quantity: 4 });
    items.push({ kind: "autoMines", quantity: 1 });
    items.push({ kind: "autoFactories", quantity: 1 });
  }
  if (items.length === 0 && ships.scoutId) items.push({ kind: "ship", designId: ships.scoutId, quantity: 1 });
  return items;
}

function colonyDesign(world: World, draft: TurnDraft): string | null {
  const hull = colonyHull(world);
  const existing = existingHull(world, hull);
  if (existing) return existing.id;
  return createdId(draft, hull);
}

function bomberDesign(world: World, draft: TurnDraft): string | null {
  const existing = world.designs.find((design) => design.hullId === "mini-bomber" && design.slots.some((slot) => slot.partId && world.rules.registry.parts.get(slot.partId)?.category === "Bomb"));
  if (existing) return existing.id;
  return createdId(draft, "mini-bomber");
}

function armedDesign(world: World, draft: TurnDraft): string | null {
  const existing = world.designs.find((design) => design.kind === "ship" && design.slots.some((slot) => slot.partId && ["Beam", "Torpedo"].includes(world.rules.registry.parts.get(slot.partId)?.category ?? "")));
  if (existing) return existing.id;
  return createdId(draft, "destroyer") ?? createdId(draft, "scout");
}

function designId(world: World, hullId: string): string | null {
  return existingHull(world, hullId)?.id ?? null;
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
