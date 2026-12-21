import { designIsLegal, synthesize } from "../design.js";
import { specOf, type World } from "../state/world.js";
import { distance } from "../state/world.js";
import { note } from "../trace.js";
import type { TurnDraft } from "../types.js";

export function planStargates(world: World, draft: TurnDraft): void {
  if (world.owned.filter((planet) => planet.starbase).length < 2) return;
  const gated = world.owned.filter((planet) => gateRange(world, planet.starbase?.designId ?? null) !== null);
  if (gated.length < 2 && world.prt === "JoAT") offerGate(world, draft);
  for (const fleet of world.fleets) {
    if (draft.jobs[fleet.id]) continue;
    if (fleet.waypoints.length > 1 || fleet.heading) continue;
    const here = gated.find((planet) => planet.id === fleet.orbiting);
    if (!here) continue;
    const dest = gated.find((planet) => planet.id !== here.id && distance(world, here.x, here.y, planet.x, planet.y) <= (gateRange(world, here.starbase?.designId ?? null) ?? 0));
    if (!dest) continue;
    draft.ops.push({
      op: "setWaypoints",
      fleetId: fleet.id,
      waypoints: [
        { target: { kind: "planet", id: here.id }, warp: 0, task: { kind: "none" } },
        { target: { kind: "planet", id: dest.id }, warp: "stargate", task: { kind: "none" } },
      ],
    });
    draft.jobs[fleet.id] = `gate:${dest.id}`;
    note(draft, `routed ${fleet.id} through the stargate to ${dest.id}`);
  }
}

function offerGate(world: World, draft: TurnDraft): void {
  const used = world.designs.filter((design) => design.kind === "starbase").length
    + draft.ops.filter((op) => op.op === "createDesign" && op.design.kind === "starbase").length;
  if (used >= world.view.me.designSlots.starbase[1]) return;
  if (world.designs.some((design) => design.kind === "starbase" && gateRange(world, design.id) !== null)) return;
  const design = synthesize(world, "space-station", `Gate ${world.view.year}`, "scan");
  if (!design) return;
  const gate = [...world.rules.registry.components.values()]
    .filter((part) => part.id.startsWith("stargate-") && part.id.includes("100"))
    .sort((left, right) => left.id.localeCompare(right.id))[0];
  if (!gate) return;
  const slot = world.rules.registry.hulls.get("space-station")?.slots.findIndex((item) => item.type === "General" || item.type === "Electrical" || item.type === "Mechanical");
  if (slot === undefined || slot < 0) return;
  if (!design.slots.some((item) => item.slotIndex === slot)) design.slots.push({ slotIndex: slot, partId: gate.id, quantity: 1 });
  const named = { ...design, name: `Gate ${world.view.year}`.slice(0, world.rules.designConfig.nameMaxLength) };
  if (!designIsLegal(world, named)) return;
  const tempId = `tmp:ai-gate-${world.view.year}`;
  draft.ops.push({ op: "createDesign", tempId, design: { ...named, id: tempId } });
  note(draft, "designed a stargate station");
}

function gateRange(world: World, designId: string | null): number | null {
  if (!designId) return null;
  const design = world.designs.find((item) => item.id === designId);
  if (!design) return null;
  try {
    return specOf(world, design).utility.stargateSafeRange;
  } catch {
    return null;
  }
}
