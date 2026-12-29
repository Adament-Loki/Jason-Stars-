import type { BattlePlan, BattleSetup, ShipDesign } from "@jason-stars/contracts";
import { simulateMany } from "@jason-stars/engine/battle";
import { catalogFromRegistry } from "@jason-stars/engine/game/client";
import { hash32 } from "../rng.js";
import { specOf, type World } from "../state/world.js";
import { tactics } from "../tactics.js";
import type { StrategicPlan } from "../types.js";
import { effectsAt } from "../policies/route.js";

export type WeaponMix = { beams: number; torpedoes: number; shields: number };

export function weaponMix(design: ShipDesign): WeaponMix {
  let beams = 0;
  let torpedoes = 0;
  let shields = 0;
  for (const slot of design.slots) {
    if (!slot.partId) continue;
    const part = slot.partId;
    if (part.includes("torpedo") || part.includes("missile")) torpedoes += slot.quantity;
    else if (part.includes("laser") || part.includes("phaser") || part.includes("beam") || part.includes("disruptor")) beams += slot.quantity;
    if (part.includes("shield")) shields += slot.quantity;
  }
  return { beams, torpedoes, shields };
}

export function torpedoOnly(world: World, designIds: string[]): boolean {
  let beams = 0;
  let torpedoes = 0;
  for (const id of designIds) {
    const design = world.designs.find((item) => item.id === id);
    if (!design) continue;
    const mix = mixFromRegistry(world, design);
    beams += mix.beams;
    torpedoes += mix.torpedoes;
  }
  return torpedoes > 0 && beams === 0;
}

export function fightHere(world: World, plan: StrategicPlan, point: { x: number; y: number }, ownIds: string[], enemyShieldShare: number): boolean {
  const effects = effectsAt(world, point);
  if (effects.some((effect) => effect.kind === "methaneCloud") && torpedoOnly(world, ownIds)) return false;
  if (effects.some((effect) => effect.kind === "ionicNebula") && plan.preset === "militarist") {
    const ownShields = ownIds.reduce((sum, id) => {
      const design = world.designs.find((item) => item.id === id);
      return sum + (design ? mixFromRegistry(world, design).shields : 0);
    }, 0);
    if (ownShields >= enemyShieldShare && enemyShieldShare > 0) return false;
  }
  return true;
}

export function oddsFavor(world: World, plan: StrategicPlan, ownDesigns: ShipDesign[], enemy: ShipDesign | null): boolean {
  if (plan.preset === "militarist") return true;
  if (!enemy || enemy.slots === null) return (plan.objective.attack ?? 0) >= plan.attackRatio;
  const seeds = Array.from({ length: Math.min(4, tactics().simSamples) }, (_, index) => hash32(`${world.view.gameId}:${world.view.year}:${index}`) % 100000);
  const setup = setupOf(world, ownDesigns[0], enemy);
  if (!setup) return false;
  let result: ReturnType<typeof simulateMany>;
  try {
    result = simulateMany(setup, seeds, undefined, catalogFromRegistry(world.rules.registry));
  } catch {
    return false;
  }
  const wins = result.wins[String(world.me)] ?? 0;
  const rate = seeds.length === 0 ? 0 : wins / seeds.length;
  return rate >= Math.min(0.8, plan.attackRatio / (plan.attackRatio + 1));
}

function setupOf(world: World, own: ShipDesign | undefined, enemy: ShipDesign): BattleSetup | null {
  if (!own) return null;
  const plan: BattlePlan = world.view.me.battlePlans[0] ?? {
    schemaVersion: 1,
    id: "default",
    name: "Default",
    targets: [{ class: "any" }],
    tactic: "maximizeDamageRatio",
    attackWho: "enemies",
  };
  return {
    schemaVersion: 1,
    seed: 1,
    location: { kind: "deepSpace", name: "ai" },
    players: [
      { num: world.me, name: "me", race: { prt: world.prt, lrts: world.lrts } },
      { num: world.me + 1, name: "them", race: { prt: "HE", lrts: [] } },
    ],
    relations: [{ a: world.me, b: world.me + 1, status: "enemy" }],
    designs: [slotsOf(own, world.me), slotsOf(enemy, world.me + 1)],
    fleets: [
      { id: "own", owner: world.me, fleetNum: 1, planId: plan.id, cargo: { ironium: 0, boranium: 0, germanium: 0, colonists: 0 }, tokens: [{ designId: own.id, quantity: 1, quantityDamaged: 0, damagePerShip: 0 }] },
      { id: "foe", owner: world.me + 1, fleetNum: 2, planId: plan.id, cargo: { ironium: 0, boranium: 0, germanium: 0, colonists: 0 }, tokens: [{ designId: enemy.id, quantity: 1, quantityDamaged: 0, damagePerShip: 0 }] },
    ],
    plans: [
      { owner: world.me, plan },
      { owner: world.me + 1, plan },
    ],
    environment: { hazards: [], shieldFactor: 1, torpedoesDisabled: false },
  };
}

function slotsOf(design: ShipDesign, owner: number): BattleSetup["designs"][number] {
  return {
    id: design.id,
    owner,
    name: design.name,
    hullId: design.hullId,
    slots: design.slots.filter((slot) => slot.partId).map((slot) => ({ slotIndex: slot.slotIndex, componentId: slot.partId ?? "", count: slot.quantity })),
  };
}

function mixFromRegistry(world: World, design: ShipDesign): WeaponMix {
  let beams = 0;
  let torpedoes = 0;
  let shields = 0;
  try {
    const spec = specOf(world, design);
    for (const weapon of spec.weapons) {
      if (weapon.kind === "torpedo") torpedoes += weapon.qty;
      else beams += weapon.qty;
    }
    shields = design.slots.filter((slot) => slot.partId && world.rules.registry.parts.get(slot.partId)?.slotType === "Shield").length;
  } catch {
    return weaponMix(design);
  }
  return { beams, torpedoes, shields };
}
