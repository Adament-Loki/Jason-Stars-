import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const strength = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../config/strength.json"), "utf8")) as { turnBudgetMs: number };
import { planBattlePlans } from "./planners/battle-plans.js";
import { planColonize } from "./planners/colonize.js";
import { planDesign } from "./planners/design.js";
import { planDiplomacy } from "./planners/diplomacy.js";
import { planEconomy } from "./planners/economy.js";
import { planEvents } from "./planners/events.js";
import { planExplore } from "./planners/explore.js";
import { planFleets } from "./planners/fleets.js";
import { planMilitary } from "./planners/military.js";
import { planMinefields } from "./planners/minefields.js";
import { planPackets } from "./planners/packets.js";
import { planResearch } from "./planners/research.js";
import { planStargates } from "./planners/stargates.js";
import { buildWorld } from "./state/world.js";
import { applyDoctrine } from "./strategy/doctrine.js";
import { buildPlan } from "./strategy/persona.js";
import { applyPhase, choosePhase } from "./strategy/phase.js";
import type { AiMemory, PlayInput, StrategicPlan, TurnDraft } from "./types.js";

export function planTurn(input: PlayInput): { draft: TurnDraft; plan: StrategicPlan; memory: AiMemory } {
  const started = Date.now();
  const budget = input.budgetMs ?? strength.turnBudgetMs;
  const world = buildWorld(input.view, input.rules, input.size);
  const goals = input.memory.goals ?? [];
  let plan = buildPlan(input.persona, input.gameSeed, input.view.me.num, goals);
  const frontier = assess(world);
  const phase = choosePhase(input.view.year, frontier);
  plan = applyPhase(plan, phase.phase);
  plan = applyDoctrine(plan, world.prt);
  const draft: TurnDraft = {
    ops: [],
    claimed: new Set(),
    jobs: {},
    traces: [],
  };
  const steps = [
    () => planDesign(world, plan, draft),
    () => planDiplomacy(world, plan, draft),
    () => planBattlePlans(world, plan, draft),
    () => planEvents(world, plan, draft),
    () => planMilitary(world, plan, draft),
    () => planResearch(world, plan, draft),
    () => planEconomy(world, plan, draft),
    () => planPackets(world, draft),
    () => planColonize(world, plan, draft),
    () => planExplore(world, plan, draft),
    () => planStargates(world, draft),
    () => planMinefields(world, draft),
    () => planFleets(world, draft),
  ];
  for (const step of steps) {
    if (Date.now() - started > budget * 0.9) break;
    step();
  }
  return {
    draft,
    plan,
    memory: {
      claimed: [...draft.claimed].filter((id) => !id.startsWith("scout:") && !id.startsWith("war:")).slice(-40),
      jobs: draft.jobs,
      traces: draft.traces.slice(-20),
      ...(goals.length > 0 ? { goals } : {}),
    },
  };
}

function assess(world: ReturnType<typeof buildWorld>) {
  const scanned = world.seen.filter((planet) => planet.scanned).length + world.owned.length;
  const total = Math.max(1, world.owned.length + world.seen.length);
  const enemies = new Set<number>();
  for (const planet of world.seen) {
    if (planet.ownerKnown && planet.owner !== null && planet.owner !== world.me) enemies.add(planet.owner);
  }
  return {
    explored: scanned / total,
    owned: world.owned.length,
    enemies: enemies.size,
    hostilePressure: enemies.size > 0 && world.owned.length <= 3 ? 0.2 : 0,
  };
}
