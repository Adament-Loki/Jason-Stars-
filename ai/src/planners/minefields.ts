import { here } from "../policies/fuel.js";
import { specOf, type World } from "../state/world.js";
import { distance } from "../state/world.js";
import { note } from "../trace.js";
import type { TurnDraft } from "../types.js";

export function planMinefields(world: World, draft: TurnDraft): void {
  for (const field of world.view.minefields) {
    if (!("detonating" in field) || !field.detonating) continue;
    if (field.owner !== world.me) continue;
    const coversHome = world.owned.some((planet) => distance(world, planet.x, planet.y, field.x, field.y) <= Math.sqrt(Math.max(0, field.mines ?? 0)) / 4);
    if (!coversHome) continue;
    draft.ops.push({ op: "setMinefieldDetonate", minefieldId: field.id, value: false });
    note(draft, `held detonation on ${field.id}`);
  }
  const layer = world.fleets.find((fleet) => !draft.jobs[fleet.id] && mineRate(world, fleet.tokens.map((token) => token.designId)) > 0 && fleet.waypoints.length <= 1 && !fleet.heading);
  const border = world.owned[0];
  if (!layer || !border || layer.orbiting !== border.id) return;
  draft.ops.push({
    op: "setWaypoints",
    fleetId: layer.id,
    waypoints: [{ ...here(layer), task: { kind: "layMines", years: "indefinite" } }],
  });
  draft.jobs[layer.id] = `mines:${border.id}`;
  note(draft, `laid mines at ${border.id}`);
}

function mineRate(world: World, designIds: string[]): number {
  let rate = 0;
  for (const id of designIds) {
    const design = world.designs.find((item) => item.id === id);
    if (!design) continue;
    try {
      rate += specOf(world, design).utility.mineLaying;
    } catch {
      rate += 0;
    }
  }
  return rate;
}
