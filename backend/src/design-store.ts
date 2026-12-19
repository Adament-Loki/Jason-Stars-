import { randomUUID } from "node:crypto";
import type { DesignContext, DesignMessage, DesignSummary, DesignerSession, EngineAdvice, HullPack, ShipDesign } from "@jason-stars/contracts";
import { defaultRace } from "@jason-stars/engine/race";
import {
  NEUTRAL_MODIFIERS,
  computeDesignSpec,
  describeHull,
  describePart,
  designCap,
  discountFactor,
  engineAdviceForDesign,
  isAvailable,
  libraryVersion,
  partFromHull,
  starterDesigns,
  validateDesignFull,
  validateHullDocument,
  upgradeCost,
  type DesignConfig,
} from "@jason-stars/engine/design";
import type { TechPart } from "@jason-stars/engine/research";
import { decodePng, openHullPacks, pngSha256, type HullPackStore } from "./hull-pack-store.js";
import { hullFitMessage, initialResearchState, researchProfileFromRace, slotAccepts, type TechRegistry } from "@jason-stars/engine/research";
import type { TechLibrary } from "./tech-library.js";

type Census = { existing: number; built: number };

export type DesignStore = {
  list(kind?: "ship" | "starbase"): { ok: true; designs: DesignSummary[] } | Failure;
  hulls(): { ok: true; hulls: unknown[] } | Failure;
  parts(hullId: string, slotIndex: number | null, showLocked: boolean): { ok: true; parts: unknown[] } | Failure;
  preview(body: unknown): { ok: true; spec: DesignSummary["spec"]; messages: DesignSummary["messages"]; engineAdvice: EngineAdvice | null } | Failure;
  upgrade(body: unknown): { ok: true; cost: DesignSummary["spec"]["cost"] } | Failure;
  create(body: unknown): { ok: true; design: DesignSummary } | Failure;
  update(id: string, body: unknown): { ok: true; design: DesignSummary } | Failure;
  copy(id: string, body: unknown): { ok: true; design: DesignSummary } | Failure;
  remove(id: string, confirm: boolean): { ok: true } | Failure;
  setCensus(id: string, census: Census): void;
  session(): { ok: true; session: DesignerSession } | Failure;
  packs(): { ok: true; packs: HullPack[] } | Failure;
  createPack(name: string): { ok: true; pack: HullPack } | Failure;
  renamePack(id: string, name: string): { ok: true; pack: HullPack } | Failure;
  deletePack(id: string): { ok: true } | Failure;
  importPack(body: unknown): { ok: true; pack: HullPack } | Failure;
  saveHull(packId: string, body: unknown): { ok: true; pack: HullPack } | Failure;
  saveArt(packId: string, hullId: string, body: unknown): { ok: true; image: string } | Failure;
  readArt(packId: string, relative: string): Buffer | null;
};

type Failure = { ok: false; status: number; message: string; reason?: string; messages?: DesignMessage[] };

export type DesignHost = "standalone" | "empire";

export function createDesignStore(
  tech: TechLibrary,
  options: { host?: DesignHost; hullPacks?: HullPackStore; hullBuilder?: boolean } = {},
): DesignStore {
  const host: DesignHost = options.host ?? "standalone";
  const packs = options.hullPacks ?? null;
  const hullBuilder = host === "standalone" && options.hullBuilder !== false;
  const designs = new Map<string, ShipDesign>();
  const census = new Map<string, Census>();
  let seeded = false;

  function ready(): { ok: true; registry: TechRegistry; config: DesignConfig; ctx: DesignContext } | Failure {
    const registry = tech.state().registry;
    const config = registry?.designConfig;
    if (!registry || !config) return { ok: false, status: 500, message: "The tech library is not ready." };
    const ctx = hostContext(registry, host);
    if (!seeded) {
      seeded = true;
      for (const design of starterDesigns(registry, ctx, config)) designs.set(design.id, design);
    }
    const merged = host === "standalone" ? withPackHulls(registry, packs) : registry;
    return { ok: true as const, registry: merged, config, ctx };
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
        const brief = describeHull(hull, current.registry, current.ctx.prt, current.ctx.techLevels);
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
          image: brief.image || null,
          description: brief.description,
          sortNumber: brief.sortNumber,
          headline: brief.headline,
          statRows: brief.statRows,
          techLevel: brief.techLevel,
          missing: access.missing,
          requires: brief.requires,
          pack: hull.origin === "custom" ? packIdOf(hull) : null,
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
        const brief = describePart(part, current.registry, current.ctx.prt, current.ctx.techLevels);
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
          image: brief.image || null,
          description: brief.description,
          sortNumber: brief.sortNumber,
          headline: brief.headline,
          keyStat: partKeyStat(part),
          statRows: brief.statRows,
          techLevel: brief.techLevel,
          missing: access.missing,
          requires: brief.requires,
          tags: part.mtOnly || part.acquisition === "mysteryTrader" ? ["Mystery Trader"] : [],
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
      const ctx = previewContext(body, current.ctx, host);
      return {
        ok: true,
        spec: computeDesignSpec(design.value, current.registry, ctx, current.config),
        messages: validateDesignFull(design.value, current.registry, ctx, current.config),
        engineAdvice: engineAdviceForDesign(design.value, current.registry, ctx, current.config),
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
      const limit = capFor(current.config, current.ctx, design.value.kind);
      const count = [...designs.values()].filter((item) => item.kind === design.value.kind).length;
      if (count >= limit) return { ok: false, status: 409, message: "Design limit reached." };
      if (nameTaken(design.value, null)) return { ok: false, status: 409, message: "Name is already used." };
      const messages = validateDesignFull(design.value, current.registry, current.ctx, current.config, { limitReached: false });
      if (messages.some((message) => message.level === "error")) return invalid(messages);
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
      if (messages.some((message) => message.level === "error")) return invalid(messages);
      const saved = { ...design.value, id, version: existing.version + 1, libraryVersion: libraryVersion(current.registry) };
      designs.set(id, saved);
      return { ok: true, design: summarize(saved, current.registry, current.ctx, current.config, false) };
    },
    copy(id, body) {
      const current = ready();
      if (!current.ok) return current;
      const existing = designs.get(id);
      if (!existing) return { ok: false, status: 404, message: "Design not found." };
      const limit = capFor(current.config, current.ctx, existing.kind);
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
    session() {
      const current = ready();
      if (!current.ok) return current;
      const caps = capsFor(current.config, current.ctx);
      return {
        ok: true as const,
        session: {
          host,
          shipCap: caps.ship,
          starbaseCap: caps.starbase,
          hullBuilder,
          unlockHulls: current.ctx.unlockHulls === true,
          ignoreTech: current.ctx.ignoreTech === true,
          ignoreTraits: current.ctx.ignoreTraits === true,
          prt: current.ctx.prt,
          lrts: [...current.ctx.lrts],
          techLevels: current.ctx.techLevels,
          construction: current.ctx.techLevels.construction,
        },
      };
    },
    packs() {
      if (!hullBuilder || !packs) return disabled();
      return { ok: true as const, packs: packs.list(slotNames()) };
    },
    createPack(name) {
      if (!hullBuilder || !packs) return disabled();
      if (!name.trim()) return { ok: false, status: 400, message: "Pack name is required." };
      return { ok: true as const, pack: packs.create(name) };
    },
    renamePack(id, name) {
      if (!hullBuilder || !packs) return disabled();
      const pack = packs.rename(id, name, slotNames());
      if (!pack) return { ok: false, status: 404, message: "Pack not found." };
      return { ok: true as const, pack };
    },
    deletePack(id) {
      if (!hullBuilder || !packs) return disabled();
      if (!packs.remove(id)) return { ok: false, status: 404, message: "Pack not found." };
      return { ok: true as const };
    },
    importPack(body) {
      if (!hullBuilder || !packs) return disabled();
      const loaded = packs.importPack(body, slotNames());
      if (!loaded.ok) return { ok: false, status: 400, message: loaded.problems.join(" ") };
      return { ok: true as const, pack: loaded.pack };
    },
    saveHull(packId, body) {
      if (!hullBuilder || !packs) return disabled();
      const current = ready();
      if (!current.ok) return current;
      const checked = validateHullDocument(body, slotNames());
      if (!checked.ok) return { ok: false, status: 400, message: checked.problems.join(" ") };
      const pack = packs.read(packId, slotNames());
      if (!pack) return { ok: false, status: 404, message: "Pack not found." };
      if (current.registry.hulls.has(checked.hull.id) && !pack.hulls.some((hull) => hull.id === checked.hull.id)) {
        return { ok: false, status: 409, message: "That hull id is already used." };
      }
      const next = pack.hulls.filter((hull) => hull.id !== checked.hull.id);
      next.push(checked.hull);
      const saved = { ...pack, hulls: next };
      packs.save(saved);
      return { ok: true as const, pack: saved };
    },
    saveArt(packId, hullId, body) {
      if (!hullBuilder || !packs) return disabled();
      const source = body && typeof body === "object" ? body as Record<string, unknown> : null;
      if (source?.attested !== true) return { ok: false, status: 400, message: "Art upload needs an attestation." };
      const files = Array.isArray(source.files) ? source.files : [];
      const decoded: { size: 64 | 128 | 512; png: Buffer }[] = [];
      for (const file of files) {
        const row = file && typeof file === "object" ? file as Record<string, unknown> : null;
        const size = row?.size === 64 || row?.size === 128 || row?.size === 512 ? row.size : null;
        const png = decodePng(row?.png);
        const sha = typeof row?.sha256 === "string" ? row.sha256 : "";
        if (!size || !png || pngSha256(png) !== sha) return { ok: false, status: 400, message: "Art file failed the PNG check." };
        decoded.push({ size, png });
      }
      if (!decoded.some((file) => file.size === 64) || !decoded.some((file) => file.size === 128) || !decoded.some((file) => file.size === 512)) {
        return { ok: false, status: 400, message: "Art upload needs 64, 128, and 512 PNG files." };
      }
      const image = packs.writeArt(packId, hullId, decoded);
      if (!image) return { ok: false, status: 400, message: "Art file failed the PNG check." };
      const pack = packs.read(packId, slotNames());
      if (pack) {
        const hull = pack.hulls.find((item) => item.id === hullId);
        const document = hull && hull.document && typeof hull.document === "object" ? { ...(hull.document as Record<string, unknown>), image } : null;
        if (hull && document) {
          hull.document = document;
          packs.save(pack);
        }
      }
      return { ok: true as const, image };
    },
    readArt(packId, relative) {
      if (!packs) return null;
      return packs.readArt(packId, relative);
    },
  };

  function slotNames(): string[] {
    return Object.keys(tech.state().registry?.slotTypes ?? {});
  }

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
  };
}

function hostContext(registry: TechRegistry, host: DesignHost): DesignContext {
  const base = empireContext(registry);
  if (host === "standalone") return { ...base, unlockHulls: true, ignoreTech: true, ignoreTraits: true };
  return { ...base, unlockHulls: false, ignoreTech: false, ignoreTraits: false };
}

function capsFor(config: DesignConfig, ctx: DesignContext): { ship: number; starbase: number } {
  if (ctx.ignoreTech === true && ctx.unlockHulls === true) {
    return { ship: config.designCaps.standalone.ship, starbase: config.designCaps.standalone.starbase };
  }
  return {
    ship: designCap(config, "ship", ctx.techLevels.construction),
    starbase: designCap(config, "starbase", ctx.techLevels.construction),
  };
}

function capFor(config: DesignConfig, ctx: DesignContext, kind: ShipDesign["kind"]): number {
  const caps = capsFor(config, ctx);
  return kind === "starbase" ? caps.starbase : caps.ship;
}

function previewContext(body: unknown, base: DesignContext, host: DesignHost): DesignContext {
  if (host !== "standalone" || !body || typeof body !== "object") return base;
  const preview = (body as { previewAs?: unknown }).previewAs;
  if (!preview || typeof preview !== "object") return base;
  const source = preview as Record<string, unknown>;
  const tech = source.techLevels && typeof source.techLevels === "object" ? source.techLevels as Record<string, unknown> : null;
  return {
    ...base,
    prt: typeof source.prt === "string" ? source.prt : base.prt,
    lrts: Array.isArray(source.lrts) ? source.lrts.filter((item): item is string => typeof item === "string") : base.lrts,
    ignoreTech: source.ignoreTech === true,
    ignoreTraits: source.ignoreTraits === true,
    unlockHulls: source.unlockHulls === true,
    techLevels: tech ? { ...base.techLevels, ...numberLevels(tech) } : base.techLevels,
  };
}

function numberLevels(source: Record<string, unknown>): DesignContext["techLevels"] {
  const read = (key: keyof DesignContext["techLevels"]) => typeof source[key] === "number" ? source[key] as number : 0;
  return {
    energy: read("energy"),
    weapons: read("weapons"),
    propulsion: read("propulsion"),
    construction: read("construction"),
    electronics: read("electronics"),
    biotechnology: read("biotechnology"),
    miniaturization: read("miniaturization"),
    planetary: read("planetary"),
  };
}

function withPackHulls(registry: TechRegistry, packs: HullPackStore | null): TechRegistry {
  if (!packs) return registry;
  const hulls = new Map(registry.hulls);
  const parts = new Map(registry.parts);
  for (const pack of packs.list(Object.keys(registry.slotTypes))) {
    for (const hull of pack.hulls) {
      if (registry.hulls.has(hull.id)) continue;
      const part = partFromHull(hull.document);
      if (!part) continue;
      part.relativePath = `hull-packs/${pack.id}/${hull.id}.json`;
      hulls.set(part.id, part);
      parts.set(part.id, part);
    }
  }
  return { ...registry, hulls, parts };
}

function packIdOf(hull: TechPart): string | null {
  const match = /^hull-packs\/([^/]+)\//.exec(hull.relativePath);
  return match?.[1] ?? null;
}

function invalid(messages: DesignMessage[]): Failure {
  return { ok: false, status: 400, reason: "invalidDesign", message: messages.find((message) => message.level === "error")?.message ?? "Design is invalid.", messages };
}

function disabled(): Failure {
  return { ok: false, status: 404, reason: "hullBuilderDisabledInGame", message: "Hull builder is not available in a game." };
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

const KEY_STAT: Record<string, string> = {
  Engine: "idealSpeed",
  BeamWeapon: "power",
  Torpedo: "power",
  Shield: "shield",
  Armor: "armor",
  Scanner: "scanRange",
  Electrical: "cloakUnits",
  Mechanical: "cargoBonus",
  Bomb: "killRate",
  MineLayer: "mineLayingRate",
  MineRobot: "miningRate",
  Orbital: "packetSpeed",
};

function partKeyStat(part: { category: string; stats: Readonly<Record<string, unknown>> }): number | null {
  const key = KEY_STAT[part.category];
  if (!key) return null;
  const value = part.stats[key];
  return typeof value === "number" ? value : null;
}
