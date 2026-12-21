import { existingHull, shipSlotsFree, synthesize } from "../design.js";
import { colonyHull, type World } from "../state/world.js";
import type { StrategicPlan, TurnDraft } from "../types.js";

export function planDesign(world: World, plan: StrategicPlan, draft: TurnDraft): void {
  if (!existingHull(world, colonyHull(world))) {
    offer(world, draft, colonyHull(world), `Colony ${world.view.year}`, "colony");
  }
  if ((plan.preset === "militarist" || (plan.objective.attack ?? 0) >= 1.4) && !hasBomber(world, draft)) {
    offer(world, draft, "mini-bomber", `Bomber ${world.view.year}`, "bomb");
  }
  if ((plan.preset === "militarist" || (plan.objective.attack ?? 0) >= 1.4) && !hasArmed(world, draft)) {
    offer(world, draft, "destroyer", `Escort ${world.view.year}`, "weapon");
  }
}

function offer(
  world: World,
  draft: TurnDraft,
  hullId: string,
  name: string,
  prefer: "bomb" | "weapon" | "scan" | "colony",
): void {
  if (!shipSlotsFree(world) && draft.ops.filter((op) => op.op === "createDesign").length + world.designs.filter((design) => design.kind === "ship").length >= world.view.me.designSlots.ship[1]) {
    return;
  }
  const used = world.designs.filter((design) => design.kind === "ship").length + draft.ops.filter((op) => op.op === "createDesign").length;
  if (used >= world.view.me.designSlots.ship[1]) return;
  const design = synthesize(world, hullId, uniqueName(world, draft, name), prefer);
  if (!design) return;
  const tempId = `tmp:ai-${world.view.year}-${draft.ops.length}`;
  draft.ops.push({ op: "createDesign", tempId, design: { ...design, id: tempId } });
}

function uniqueName(world: World, draft: TurnDraft, base: string): string {
  const names = new Set([
    ...world.designs.map((design) => design.name.toLowerCase()),
    ...draft.ops.flatMap((op) => op.op === "createDesign" ? [op.design.name.toLowerCase()] : []),
  ]);
  if (!names.has(base.toLowerCase())) return base;
  return `${base} ${draft.ops.length}`.slice(0, world.rules.designConfig.nameMaxLength);
}

function hasBomber(world: World, draft: TurnDraft): boolean {
  if (world.designs.some((design) => design.hullId === "mini-bomber")) return true;
  return draft.ops.some((op) => op.op === "createDesign" && op.design.hullId === "mini-bomber");
}

function hasArmed(world: World, draft: TurnDraft): boolean {
  if (world.designs.some((design) => design.slots.some((slot) => slot.partId && ["Beam", "Torpedo"].includes(world.rules.registry.parts.get(slot.partId)?.category ?? "")))) {
    return true;
  }
  return draft.ops.some((op) => op.op === "createDesign" && op.design.hullId === "destroyer");
}
