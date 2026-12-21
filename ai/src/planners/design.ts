import { existingHull, legalStarbase, synthesize } from "../design.js";
import { specOf } from "../state/world.js";
import { colonyHull, type World } from "../state/world.js";
import type { StrategicPlan, TurnDraft } from "../types.js";

export function planDesign(world: World, plan: StrategicPlan, draft: TurnDraft): void {
  if (!existingHull(world, colonyHull(world))) {
    offer(world, draft, colonyHull(world), `Colony ${world.view.year}`, "colony");
  }
  if (needsBetterHull(world, "scout")) {
    offer(world, draft, "scout", `Scout ${world.view.year}`, "scan");
  }
  if (needsBetterHull(world, colonyHull(world))) {
    offer(world, draft, colonyHull(world), `Colony ${world.view.year}`, "colony");
  }
  if (!legalStarbase(world) && !draft.ops.some((op) => op.op === "createDesign" && op.design.kind === "starbase")) {
    offer(world, draft, "space-station", `Station ${world.view.year}`, "scan");
  }
  if ((plan.preset === "militarist" || (plan.objective.attack ?? 0) >= 1.4) && !hasBomber(world, draft)) {
    offer(world, draft, "mini-bomber", `Bomber ${world.view.year}`, "bomb");
  }
  if ((plan.preset === "militarist" || (plan.objective.attack ?? 0) >= 1.4) && !hasArmed(world, draft)) {
    offer(world, draft, "destroyer", `Escort ${world.view.year}`, "weapon");
  }
  if (enemyUsesTorpedoes(world) && world.view.hazards.some((hazard) => hazard.kind === "methaneCloud" && !hazard.stale) && !hasBeam(world, draft)) {
    offer(world, draft, "destroyer", `Beam ${world.view.year}`, "weapon");
  }
}

function enemyUsesTorpedoes(world: World): boolean {
  return world.view.designs.intel.some((design) => design.slots?.some((slot) => slot.partId && world.rules.registry.parts.get(slot.partId)?.slotType === "Torpedo"));
}

function hasBeam(world: World, draft: TurnDraft): boolean {
  const beam = (design: { slots: { partId: string | null }[] }) => design.slots.some((slot) => slot.partId && world.rules.registry.parts.get(slot.partId)?.slotType === "Beam");
  if (world.designs.some((design) => beam(design))) return true;
  return draft.ops.some((op) => op.op === "createDesign" && beam(op.design));
}

function offer(
  world: World,
  draft: TurnDraft,
  hullId: string,
  name: string,
  prefer: "bomb" | "weapon" | "scan" | "colony",
): void {
  const hull = world.rules.registry.hulls.get(hullId);
  const kind = hull?.category === "StarbaseHull" ? "starbase" : "ship";
  const cap = world.view.me.designSlots[kind][1];
  const used = world.designs.filter((design) => design.kind === kind).length
    + draft.ops.filter((op) => op.op === "createDesign" && op.design.kind === kind).length;
  if (used >= cap) return;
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

function needsBetterHull(world: World, hullId: string): boolean {
  const next = synthesize(world, hullId, `Probe ${hullId}`, hullId.includes("colony") ? "colony" : "scan");
  if (!next) return false;
  const nextEngine = next.slots.find((slot) => world.rules.registry.parts.get(slot.partId ?? "")?.category === "Engine")?.partId;
  if (!nextEngine) return false;
  let nextRange = 0;
  try {
    nextRange = specOf(world, next).rangeEmpty ?? 0;
  } catch {
    nextRange = 0;
  }
  return !world.designs.some((design) => {
    if (design.hullId !== hullId || design.kind !== "ship") return false;
    if (!design.slots.some((slot) => slot.partId === nextEngine)) return false;
    try {
      return (specOf(world, design).rangeEmpty ?? 0) >= nextRange * 0.98;
    } catch {
      return false;
    }
  });
}

function hasBomber(world: World, draft: TurnDraft): boolean {
  if (world.designs.some((design) => design.hullId === "mini-bomber")) return true;
  return draft.ops.some((op) => op.op === "createDesign" && op.design.hullId === "mini-bomber");
}

function hasArmed(world: World, draft: TurnDraft): boolean {
  if (world.designs.some((design) => design.hullId === "destroyer" || design.slots.some((slot) => slot.partId && ["Beam", "Torpedo"].includes(world.rules.registry.parts.get(slot.partId)?.category ?? "")))) {
    return true;
  }
  return draft.ops.some((op) => op.op === "createDesign" && op.design.hullId === "destroyer");
}
