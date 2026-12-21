import type { QueueItem } from "@jason-stars/contracts";
import { here } from "../policies/fuel.js";
import { warpForDistance } from "../policies/warp.js";
import { distance, hullOf, isArmed, isColonizer, type World } from "../state/world.js";
import { tactics } from "../tactics.js";
import { note } from "../trace.js";
import type { StrategicPlan, TurnDraft } from "../types.js";

export function planEvents(world: World, plan: StrategicPlan, draft: TurnDraft): void {
  const warned = warnedPlanets(world);
  for (const planetId of warned) {
    draft.claimed.add(`warn:${planetId}`);
    delayExpensive(draft, planetId);
    note(draft, `held colony drop at ${planetId} after asteroid warning`);
  }
  for (const planetId of scoredPlanets(world)) {
    draft.claimed.add(`hot:${planetId}`);
    note(draft, `raised ${planetId} after a mineral event`);
  }
  meetTrader(world, plan, draft);
}

export function warnedPlanets(world: World): string[] {
  const ids = new Set<string>();
  for (const message of world.view.messages) {
    if (message.type !== "asteroidWarning") continue;
    const planetId = message.payload.planetId;
    if (typeof planetId === "string") ids.add(planetId);
  }
  return [...ids].sort();
}

export function scoredPlanets(world: World): string[] {
  const ids = new Set<string>();
  for (const message of world.view.messages) {
    if (message.type !== "mineralDiscovery" && message.type !== "asteroidImpact") continue;
    const planetId = message.payload.planetId;
    if (typeof planetId === "string") ids.add(planetId);
  }
  return [...ids].sort();
}

export function artifactBonus(plan: StrategicPlan): number {
  const config = tactics();
  const chance = config.artifact.chance.medium;
  const points = Math.max(config.artifact.floor, 1000 * config.artifact.nextLevelShare);
  return chance * points * (plan.preset === "technologist" ? config.traderValue.technologist : config.traderValue[plan.preset] ?? 1) / 500;
}

function delayExpensive(draft: TurnDraft, planetId: string): void {
  const op = draft.ops.find((item) => item.op === "setQueue" && item.planetId === planetId);
  if (!op || op.op !== "setQueue") return;
  const later: QueueItem[] = [];
  const sooner: QueueItem[] = [];
  for (const item of op.items) {
    if (item.kind === "ship" || item.kind === "starbase" || item.kind === "packet") later.push(item);
    else sooner.push(item);
  }
  op.items = [...sooner, ...later];
}

function meetTrader(world: World, plan: StrategicPlan, draft: TurnDraft): void {
  const trader = world.view.mysteryTraders[0];
  if (!trader) return;
  const value = tactics().traderValue[plan.preset] ?? 1;
  if (value < 1.1) return;
  const home = world.owned.find((planet) => distance(world, planet.x, planet.y, trader.x, trader.y) <= tactics().traderRange);
  if (!home) return;
  const fleet = world.fleets.find((item) => !draft.jobs[item.id] && !isColonizer(world, item) && hullOf(world, item) !== "scout" && !isArmed(world, item) && item.waypoints.length <= 1 && !item.heading);
  if (!fleet) return;
  draft.ops.push({
    op: "setWaypoints",
    fleetId: fleet.id,
    waypoints: [
      here(fleet),
      {
        target: { kind: "mysteryTrader" },
        warp: warpForDistance(world, fleet, distance(world, fleet.x, fleet.y, trader.x, trader.y), false),
        task: { kind: "none" },
      },
    ],
  });
  draft.jobs[fleet.id] = `trader:${trader.id}`;
  note(draft, `sent ${fleet.id} to Mystery Trader ${trader.id}`);
}
