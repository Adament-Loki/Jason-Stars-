import { randomUUID } from "node:crypto";
import type { DesignContext, DesignSummary, ShipDesign } from "@jason-stars/contracts";
import { defaultRace } from "@jason-stars/engine/race";
import {
  NEUTRAL_MODIFIERS,
  computeDesignSpec,
  discountFactor,
  upgradeCost,
  isAvailable,
  libraryVersion,
  starterDesigns,
  validateDesignFull,
  type DesignConfig,
} from "@jason-stars/engine/design";
import { hullFitMessage, initialResearchState, researchProfileFromRace, slotAccepts, type TechRegistry } from "@jason-stars/engine/research";
import type { TechLibrary } from "./tech-library.js";

type Census = { existing: number; built: number };

export type DesignStore = {
  list(kind?: "ship" | "starbase"): { ok: true; designs: DesignSummary[] } | Failure;
  hulls(): { ok: true; hulls: unknown[] } | Failure;
  parts(hullId: string, slotIndex: number | null, showLocked: boolean): { ok: true; parts: unknown[] } | Failure;
  preview(body: unknown): { ok: true; spec: DesignSummary["spec"]; messages: DesignSummary["messages"] } | Failure;
  upgrade(body: unknown): { ok: true; cost: DesignSummary["spec"]["cost"] } | Failure;
  create(body: unknown): { ok: true; design: DesignSummary } | Failure;
  update(id: string, body: unknown): { ok: true; design: DesignSummary } | Failure;
  copy(id: string, body: unknown): { ok: true; design: DesignSummary } | Failure;
  remove(id: string, confirm: boolean): { ok: true } | Failure;
  setCensus(id: string, census: Census): void;
};

type Failure = { ok: false; status: number; message: string };

export function createDesignStore(tech: TechLibrary): DesignStore {
  const designs = new Map<string, ShipDesign>();
  const census = new Map<string, Census>();
  let seeded = false;

  function ready(): { ok: true; registry: TechRegistry; config: DesignConfig; ctx: DesignContext } | Failure {
    const registry = tech.state().registry;
    const config = registry?.designConfig;
    if (!registry || !config) return { ok: false, status: 500, message: "The tech library is not ready." };
    if (!seeded) {
      seeded = true;
      for (const design of starterDesigns(registry, empireContext(registry), config)) designs.set(design.id, design);
    }
    return { ok: true as const, registry, config, ctx: empireContext(registry) };
  }

  function summarize(design: ShipDesign, registry: TechRegistry, ctx: DesignContext, config: DesignConfig, locked: boolean): DesignSummary {
    const count = census.get(design.id) ?? { existing: 0, built: 0 };
    const names = [...designs.values()]
      .filter((other) => other.id !== design.id && other.kind === design.kind)
      .map((other) => other.name);
    return {
      ...design,
      spec: computeDesignSpec(design, registry, ctx, config),
      messages: validateDesignFull(design, registry, ctx, config, {
        siblingNames: names,
        locked,
        currentLibraryVersion: libraryVersion(registry),
      }),
      locked,
      existing: count.existing,
      built: count.built,
    };
  }

  return {
    list(kind) {
      const current = ready();
      if (!current.ok) return current;
      const rows = [...designs.values()]
        .filter((design) => !kind || design.kind === kind)
        .map((design) => summarize(design, current.registry, current.ctx, current.config, isLocked(design.id)));
      return { ok: true, designs: rows };
    },
    hulls() {
      const current = ready();
      if (!current.ok) return current;
      const hulls = [...current.registry.hulls.values()].map((hull) => {
        const access = isAvailable(hull, current.ctx, current.registry);
        return {
          id: hull.id,
          name: hull.name,
          category: hull.category,
          kind: hull.category === "StarbaseHull" ? "starbase" : "ship",
          sizeClass: hull.sizeClass,
          sizeRank: hull.sizeRank,
          cost: hull.cost,
          mass: hull.mass,
          slots: hull.slots,
          layout: hull.layout,
          imageCount: 4,
          available: access.available,
          reason: access.reason,
          slotSummary: hull.slots.map((slot) => `${slot.count} ${slot.type}`).join(", "),
        };
      });
      return { ok: true, hulls };
    },
    parts(hullId, slotIndex, showLocked) {
      const current = ready();
      if (!current.ok) return current;
      const hull = current.registry.hulls.get(hullId);
      if (!hull) return { ok: false, status: 404, message: "Hull not found." };
      const slot = slotIndex === null ? null : hull.slots[slotIndex];
      const factor = discountFactor(current.ctx.techLevels.miniaturization, current.registry.config);
      const parts = [...current.registry.components.values()].flatMap((part) => {
        if (slot && !slotAccepts(current.registry.slotTypes, slot.type, part)) return [];
        if (slot && hullFitMessage(part, hull)) return [];
        const access = isAvailable(part, current.ctx, current.registry);
        if (!access.available && !showLocked) return [];
        return [{
          id: part.id,
          name: part.name,
          category: part.category,
          slotType: part.slotType,
          cost: part.cost,
          discounted: {
            resources: Math.ceil(part.cost.resources * factor),
            ironium: Math.ceil(part.cost.ironium * factor),
            boranium: Math.ceil(part.cost.boranium * factor),
            germanium: Math.ceil(part.cost.germanium * factor),
          },
          mass: part.mass,
          available: access.available,
          reason: access.reason,
        }];
      });
      parts.sort((left, right) => left.name.localeCompare(right.name));
      return { ok: true, parts };
    },
    preview(body) {
      const current = ready();
      if (!current.ok) return current;
      const design = readDesign(body, "preview");
      if (!design.ok) return design;
      return {
        ok: true,
        spec: computeDesignSpec(design.value, current.registry, current.ctx, current.config),
        messages: validateDesignFull(design.value, current.registry, current.ctx, current.config),
      };
    },
    upgrade(body) {
      const current = ready();
      if (!current.ok) return current;
      if (!body || typeof body !== "object") return { ok: false, status: 400, message: "Upgrade body must be an object." };
      const source = body as Record<string, unknown>;
      const previous = readDesign(source.old, "old");
      const next = readDesign(source.next, "next");
      if (!previous.ok) return previous;
      if (!next.ok) return next;
      const priced = upgradeCost(previous.value, next.value, current.registry, current.ctx, current.config);
      if (!priced.ok) return { ok: false, status: 400, message: priced.message };
      return { ok: true, cost: priced.cost };
    },
    create(body) {
      const current = ready();
      if (!current.ok) return current;
      const design = readDesign(body, randomUUID());
      if (!design.ok) return design;
      const limit = design.value.kind === "starbase" ? current.config.maxStarbaseDesigns : current.config.maxShipDesigns;
      const count = [...designs.values()].filter((item) => item.kind === design.value.kind).length;
      if (count >= limit) return { ok: false, status: 409, message: "Design limit reached." };
      if (nameTaken(design.value, null)) return { ok: false, status: 409, message: "Name is already used." };
      const messages = validateDesignFull(design.value, current.registry, current.ctx, current.config, { limitReached: false });
      if (messages.some((message) => message.level === "error")) {
        return { ok: false, status: 400, message: messages.find((message) => message.level === "error")?.message ?? "Design is invalid." };
      }
      const saved = { ...design.value, version: 1, libraryVersion: libraryVersion(current.registry) };
      designs.set(saved.id, saved);
      return { ok: true, design: summarize(saved, current.registry, current.ctx, current.config, false) };
    },
    update(id, body) {
      const current = ready();
      if (!current.ok) return current;
      const existing = designs.get(id);
      if (!existing) return { ok: false, status: 404, message: "Design not found." };
      if (isLocked(id)) return { ok: false, status: 409, message: "This design is locked because ships exist." };
      const design = readDesign(body, id);
      if (!design.ok) return design;
      if (design.value.version !== existing.version) return { ok: false, status: 409, message: "This design was saved somewhere else." };
      if (nameTaken(design.value, id)) return { ok: false, status: 409, message: "Name is already used." };
      const messages = validateDesignFull(design.value, current.registry, current.ctx, current.config);
      if (messages.some((message) => message.level === "error")) {
        return { ok: false, status: 400, message: messages.find((message) => message.level === "error")?.message ?? "Design is invalid." };
      }
      const saved = { ...design.value, id, version: existing.version + 1, libraryVersion: libraryVersion(current.registry) };
      designs.set(id, saved);
      return { ok: true, design: summarize(saved, current.registry, current.ctx, current.config, false) };
    },
    copy(id, body) {
      const current = ready();
      if (!current.ok) return current;
      const existing = designs.get(id);
      if (!existing) return { ok: false, status: 404, message: "Design not found." };
      const limit = existing.kind === "starbase" ? current.config.maxStarbaseDesigns : current.config.maxShipDesigns;
      const count = [...designs.values()].filter((item) => item.kind === existing.kind).length;
      if (count >= limit) return { ok: false, status: 409, message: "Design limit reached." };
      const requested = body && typeof body === "object" && !Array.isArray(body) ? (body as { name?: unknown }).name : undefined;
      const baseName = typeof requested === "string" && requested.trim() ? requested.trim() : `${existing.name} copy`;
      const name = freeName(baseName, existing.kind, current.config.nameMaxLength);
      const saved: ShipDesign = {
        ...existing,
        id: randomUUID(),
        name,
        version: 1,
        libraryVersion: libraryVersion(current.registry),
      };
      designs.set(saved.id, saved);
      return { ok: true, design: summarize(saved, current.registry, current.ctx, current.config, false) };
    },
    remove(id, confirm) {
      const current = ready();
      if (!current.ok) return current;
      const existing = designs.get(id);
      if (!existing) return { ok: false, status: 404, message: "Design not found." };
      const count = census.get(id) ?? { existing: 0, built: 0 };
      if (count.existing > 0 && !confirm) return { ok: false, status: 409, message: "Deleting this design destroys the ships built from it." };
      designs.delete(id);
      census.delete(id);
      return { ok: true };
    },
    setCensus(id, next) {
      census.set(id, next);
    },
  };

  function isLocked(id: string): boolean {
    return (census.get(id)?.existing ?? 0) > 0;
  }

  function freeName(baseName: string, kind: ShipDesign["kind"], max: number): string {
    const trimmed = baseName.trim().slice(0, max);
    if (!taken(trimmed, kind, null)) return trimmed;
    for (let index = 2; index < 1000; index += 1) {
      const suffix = ` ${index}`;
      const candidate = `${baseName.trim().slice(0, Math.max(1, max - suffix.length))}${suffix}`;
      if (!taken(candidate, kind, null)) return candidate;
    }
    return trimmed;
  }

  function taken(name: string, kind: ShipDesign["kind"], exceptId: string | null): boolean {
    const key = name.trim().toLowerCase();
    return [...designs.values()].some((other) => other.id !== exceptId && other.kind === kind && other.name.trim().toLowerCase() === key);
  }

  function nameTaken(design: ShipDesign, exceptId: string | null): boolean {
    const name = design.name.trim().toLowerCase();
    return [...designs.values()].some((other) => other.id !== exceptId && other.kind === design.kind && other.name.trim().toLowerCase() === name);
  }
}

function empireContext(registry: TechRegistry): DesignContext {
  const race = defaultRace("JoAT");
  const mapped = researchProfileFromRace(
    {
      prt: race.prt,
      lrts: race.lrts,
      rates: race.rates,
      tech: race.tech,
      name: race.name,
      ...(race.rates8 ? { rates8: race.rates8 } : {}),
      ...(race.tech8 ? { tech8: race.tech8 } : {}),
    },
    registry.config,
  );
  const starting = mapped.ok ? mapped.profile.startingTech : undefined;
  const state = initialResearchState({
    config: registry.config,
    ...(starting ? { startingTech: starting } : {}),
    budgetPct: registry.config.researchBudget.defaultPct,
  });
  return {
    techLevels: state.level,
    prt: race.prt,
    lrts: [...race.lrts],
    ownedMtParts: [],
    raceModifiers: { ...NEUTRAL_MODIFIERS },
    unlockHulls: true,
  };
}

function readDesign(body: unknown, id: string): { ok: true; value: ShipDesign } | Failure {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, status: 400, message: "Design body must be an object." };
  const source = body as Record<string, unknown>;
  const hullId = typeof source.hullId === "string" ? source.hullId : "";
  const name = typeof source.name === "string" ? source.name : "";
  const kind = source.kind === "starbase" ? "starbase" : "ship";
  if (!hullId) return { ok: false, status: 400, message: "Design needs a hull." };
  const slots = Array.isArray(source.slots)
    ? source.slots.flatMap((slot) => {
        if (!slot || typeof slot !== "object") return [];
        const record = slot as Record<string, unknown>;
        const slotIndex = typeof record.slotIndex === "number" ? record.slotIndex : -1;
        const quantity = typeof record.quantity === "number" ? record.quantity : 0;
        const partId = typeof record.partId === "string" ? record.partId : null;
        if (slotIndex < 0) return [];
        return [{ slotIndex, partId, quantity }];
      })
    : [];
  return {
    ok: true,
    value: {
      id: typeof source.id === "string" && source.id ? source.id : id,
      empireId: "demo",
      kind,
      name,
      notes: typeof source.notes === "string" ? source.notes.slice(0, 1000) : "",
      hullId,
      imageIndex: typeof source.imageIndex === "number" ? source.imageIndex : 0,
      slots,
      version: typeof source.version === "number" ? source.version : 0,
      createdTurn: 0,
      libraryVersion: typeof source.libraryVersion === "string" ? source.libraryVersion : "",
      ownerKind: "own",
      obsolete: false,
    },
  };
}
