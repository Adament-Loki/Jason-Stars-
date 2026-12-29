import { randomUUID } from "node:crypto";
import type { DesignContext, GameState, PlayerState, ResearchField, ShipDesign } from "@jason-stars/contracts";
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
  upgradeCost,
  validateDesignFull,
} from "@jason-stars/engine/design";
import { raceFromJson } from "@jason-stars/engine/race";
import {
  FIELDS,
  buildCatalog,
  emptyLevels,
  filterCatalog,
  focusAllocation,
  hullFitMessage,
  isField,
  partDetail,
  researchProfileFromRace,
  researchView,
  slotAccepts,
  type Field,
  type PartAvailability,
  type TreeQuery,
} from "@jason-stars/engine/research";
import { projectView, type RulesBundle } from "@jason-stars/engine/game";
import type { GameStore } from "./db/store.js";
import { TurnError, appendOps, draftState } from "./turn-service.js";

export function researchDocument(store: GameStore, gameId: string, state: GameState, seat: number, rules: RulesBundle) {
  const draft = draftState(store, gameId, state, seat, rules);
  const player = playerOf(draft, seat);
  const view = projectView(draft, seat, rules, { gameId, includeDerived: true });
  const planets = view.derived?.planets;
  let resources = 0;
  if (planets && typeof planets === "object") {
    for (const row of Object.values(planets as Record<string, { resources?: number }>)) {
      resources += typeof row.resources === "number" ? row.resources : 0;
    }
  }
  return researchView({
    registry: rules.registry,
    state: player.research,
    profile: profileOf(player, draft.slowTech, rules),
    resourcesPerTurn: resources,
  });
}

export function saveResearch(
  store: GameStore,
  gameId: string,
  state: GameState,
  seat: number,
  rules: RulesBundle,
  body: unknown,
) {
  const draft = draftState(store, gameId, state, seat, rules);
  const player = playerOf(draft, seat);
  if (!isRecord(body) || typeof body.budgetPct !== "number") {
    throw new TurnError(400, "budgetPct", "Research needs a budget percent.");
  }
  const allocation = isRecord(body.allocation) ? numberRecord(body.allocation, player.research.allocation) : { ...player.research.allocation };
  const locks = isRecord(body.locks) ? boolRecord(body.locks, player.research.locks) : { ...player.research.locks };
  const grPrimary = typeof body.grPrimary === "string" && isField(body.grPrimary) ? body.grPrimary : player.research.grPrimary;
  requireAccepted(appendOps(store, gameId, state, seat, {
    ops: [{ op: "setResearch", budgetPct: body.budgetPct, allocation, locks, grPrimary }],
  }, rules));
  return researchDocument(store, gameId, state, seat, rules);
}

export function researchTree(store: GameStore, gameId: string, state: GameState, seat: number, rules: RulesBundle, query: URLSearchParams) {
  const draft = draftState(store, gameId, state, seat, rules);
  const player = playerOf(draft, seat);
  const profile = profileOf(player, draft.slowTech, rules);
  const field = query.get("field");
  const availability = query.get("state");
  const treeQuery: TreeQuery = {
    showUnusable: query.get("showUnusable") === "1",
    combinedOnly: query.get("combined") === "1",
    planetaryOnly: query.get("planetary") === "1",
    ...(field && isField(field) ? { field } : {}),
    ...(isAvailability(availability) ? { state: availability } : {}),
    ...(query.get("category") ? { category: query.get("category") ?? "" } : {}),
    ...(query.get("text") ? { text: query.get("text") ?? "" } : {}),
  };
  const parts = filterCatalog(buildCatalog({ registry: rules.registry, profile, state: player.research, fresh: new Set() }), treeQuery);
  return { schema: "researchTree", levels: player.research.level, parts, notices: [] };
}

export function researchPart(store: GameStore, gameId: string, state: GameState, seat: number, rules: RulesBundle, partId: string) {
  const draft = draftState(store, gameId, state, seat, rules);
  const player = playerOf(draft, seat);
  const detail = partDetail({
    registry: rules.registry,
    profile: profileOf(player, draft.slowTech, rules),
    state: player.research,
    partId,
    fresh: new Set(),
  });
  if (!detail) throw new TurnError(404, "part", "Unknown part.");
  return { schema: "researchPart", part: detail };
}

export function focusResearch(
  store: GameStore,
  gameId: string,
  state: GameState,
  seat: number,
  rules: RulesBundle,
  body: unknown,
) {
  const partId = isRecord(body) && typeof body.partId === "string" ? body.partId : "";
  const draft = draftState(store, gameId, state, seat, rules);
  const player = playerOf(draft, seat);
  const part = rules.registry.parts.get(partId);
  if (!part) throw new TurnError(404, "part", "Unknown part.");
  const detail = partDetail({
    registry: rules.registry,
    profile: profileOf(player, draft.slowTech, rules),
    state: player.research,
    partId,
    fresh: new Set(),
  });
  if (!detail) throw new TurnError(404, "part", "Unknown part.");
  const missing = emptyLevels(0);
  for (const field of FIELDS) missing[field] = detail.missing[field] ?? 0;
  const profile = profileOf(player, draft.slowTech, rules);
  if (profile.generalized) {
    const primary = FIELDS.reduce((best, field) => (missing[field] > missing[best] ? field : best), "energy" as Field);
    return saveResearch(store, gameId, state, seat, rules, { budgetPct: player.research.budgetPct, grPrimary: primary });
  }
  const allocation = focusAllocation(missing, player.research.locks, player.research.allocation);
  return saveResearch(store, gameId, state, seat, rules, {
    budgetPct: player.research.budgetPct,
    allocation,
    locks: player.research.locks,
  });
}

export function designSession(store: GameStore, gameId: string, state: GameState, seat: number, rules: RulesBundle) {
  const player = playerOf(draftState(store, gameId, state, seat, rules), seat);
  const ctx = contextOf(player);
  const construction = ctx.techLevels.construction;
  return {
    host: "empire" as const,
    shipCap: designCap(rules.designConfig, "ship", construction),
    starbaseCap: designCap(rules.designConfig, "starbase", construction),
    hullBuilder: false,
    unlockHulls: false,
    ignoreTech: false,
    ignoreTraits: false,
    prt: ctx.prt,
    lrts: ctx.lrts,
    techLevels: ctx.techLevels,
    construction,
    nextConstructionUnlock: nextUnlock(construction),
  };
}

export function designList(store: GameStore, gameId: string, state: GameState, seat: number, rules: RulesBundle, kind?: "ship" | "starbase") {
  const draft = draftState(store, gameId, state, seat, rules);
  const ctx = contextOf(playerOf(draft, seat));
  return draft.designs
    .filter((design) => design.empireId === String(seat) && (!kind || design.kind === kind))
    .map((design) => summarize(draft, design, ctx, rules));
}

export function designHulls(store: GameStore, gameId: string, state: GameState, seat: number, rules: RulesBundle): Record<string, unknown>[] {
  const ctx = contextOf(playerOf(draftState(store, gameId, state, seat, rules), seat));
  return [...rules.registry.hulls.values()].map((hull) => {
    const access = isAvailable(hull, ctx, rules.registry);
    const brief = describeHull(hull, rules.registry, ctx.prt, ctx.techLevels);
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
      pack: null,
      available: access.available,
      reason: access.reason,
      slotSummary: hull.slots.map((slot) => `${slot.count} ${slot.type}`).join(", "),
    };
  });
}

export function designParts(
  store: GameStore,
  gameId: string,
  state: GameState,
  seat: number,
  rules: RulesBundle,
  hullId: string,
  slotIndex: number | null,
  showLocked: boolean,
): Record<string, unknown>[] {
  const ctx = contextOf(playerOf(draftState(store, gameId, state, seat, rules), seat));
  const hull = rules.registry.hulls.get(hullId);
  if (!hull) throw new TurnError(404, "hullId", "Hull not found.");
  const slot = slotIndex === null ? null : hull.slots[slotIndex];
  const factor = discountFactor(ctx.techLevels.miniaturization, rules.registry.config);
  const parts = [...rules.registry.components.values()].flatMap((part) => {
    if (slot && !slotAccepts(rules.registry.slotTypes, slot.type, part)) return [];
    if (slot && hullFitMessage(part, hull)) return [];
    const access = isAvailable(part, ctx, rules.registry);
    if (!access.available && !showLocked) return [];
    const brief = describePart(part, rules.registry, ctx.prt, ctx.techLevels);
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
  return parts;
}

export function designPreview(store: GameStore, gameId: string, state: GameState, seat: number, rules: RulesBundle, body: unknown) {
  const ctx = contextOf(playerOf(draftState(store, gameId, state, seat, rules), seat));
  const design = readDesign(body);
  if (!design) throw new TurnError(400, "design", "Design body must be an object.");
  return {
    spec: computeDesignSpec(design, rules.registry, ctx, rules.designConfig),
    messages: validateDesignFull(design, rules.registry, ctx, rules.designConfig),
    engineAdvice: engineAdviceForDesign(design, rules.registry, ctx, rules.designConfig),
  };
}

export function designUpgrade(store: GameStore, gameId: string, state: GameState, seat: number, rules: RulesBundle, body: unknown) {
  if (!isRecord(body)) throw new TurnError(400, "body", "Upgrade body must be an object.");
  const previous = readDesign(body.old);
  const next = readDesign(body.next);
  if (!previous || !next) throw new TurnError(400, "design", "Upgrade needs the old and next designs.");
  const priced = upgradeCost(previous, next, rules.registry, contextOf(playerOf(draftState(store, gameId, state, seat, rules), seat)), rules.designConfig);
  if (!priced.ok) throw new TurnError(400, "design", priced.message);
  return priced.cost;
}

export function mutateDesign(
  store: GameStore,
  gameId: string,
  state: GameState,
  seat: number,
  rules: RulesBundle,
  action: "create" | "update" | "copy" | "delete",
  id: string | undefined,
  body: unknown,
  confirm: boolean,
) {
  const before = new Set(draftState(store, gameId, state, seat, rules).designs.map((design) => design.id));
  if (action === "create") {
    const design = readDesign(body);
    if (!design) throw new TurnError(400, "design", "Design body must be an object.");
    requireAccepted(appendOps(store, gameId, state, seat, {
      ops: [{ op: "createDesign", tempId: `tmp:${randomUUID()}`, design: { ...design, empireId: String(seat) } }],
    }, rules));
    return findNew(store, gameId, state, seat, rules, before);
  }
  if (action === "update") {
    if (!id) throw new TurnError(400, "design", "Design id is required.");
    const existing = draftState(store, gameId, state, seat, rules).designs.find((design) => design.id === id && design.empireId === String(seat));
    if (!existing) throw new TurnError(404, "design", "Design not found.");
    const design = readDesign(body);
    if (!design) throw new TurnError(400, "design", "Design body must be an object.");
    requireAccepted(appendOps(store, gameId, state, seat, {
      ops: [{ op: "updateDesign", designId: id, design, version: existing.version }],
    }, rules));
    return findById(store, gameId, state, seat, rules, id);
  }
  if (action === "copy") {
    if (!id) throw new TurnError(400, "design", "Design id is required.");
    const name = isRecord(body) && typeof body.name === "string" ? body.name : undefined;
    requireAccepted(appendOps(store, gameId, state, seat, {
      ops: [{ op: "copyDesign", designId: id, tempId: `tmp:${randomUUID()}`, ...(name ? { name } : {}) }],
    }, rules));
    return findNew(store, gameId, state, seat, rules, before);
  }
  if (!id) throw new TurnError(400, "design", "Design id is required.");
  requireAccepted(appendOps(store, gameId, state, seat, {
    ops: [{ op: "deleteDesign", designId: id, confirmDestroy: confirm }],
  }, rules));
  return null;
}

function findNew(store: GameStore, gameId: string, state: GameState, seat: number, rules: RulesBundle, before: ReadonlySet<string>) {
  const draft = draftState(store, gameId, state, seat, rules);
  const design = draft.designs.find((item) => item.empireId === String(seat) && !before.has(item.id));
  if (!design) throw new TurnError(400, "design", "The design order was not accepted.");
  return summarize(draft, design, contextOf(playerOf(draft, seat)), rules);
}

function findById(store: GameStore, gameId: string, state: GameState, seat: number, rules: RulesBundle, id: string) {
  const draft = draftState(store, gameId, state, seat, rules);
  const design = draft.designs.find((item) => item.id === id && item.empireId === String(seat));
  if (!design) throw new TurnError(400, "design", "The design order was not accepted.");
  return summarize(draft, design, contextOf(playerOf(draft, seat)), rules);
}

function summarize(state: GameState, design: ShipDesign, ctx: DesignContext, rules: RulesBundle) {
  const names = state.designs.filter((other) => other.id !== design.id && other.kind === design.kind).map((other) => other.name);
  const existing = state.fleets.reduce((sum, fleet) => sum + fleet.tokens.filter((token) => token.designId === design.id).reduce((count, token) => count + token.quantity, 0), 0);
  return {
    ...design,
    spec: computeDesignSpec(design, rules.registry, ctx, rules.designConfig),
    messages: validateDesignFull(design, rules.registry, ctx, rules.designConfig, {
      siblingNames: names,
      locked: existing > 0,
      currentLibraryVersion: libraryVersion(rules.registry),
    }),
    locked: existing > 0,
    existing,
    built: existing,
  };
}

function profileOf(player: PlayerState, slowTech: boolean, rules: RulesBundle) {
  const race = raceFromJson(player.race);
  const mapped = researchProfileFromRace({
    prt: race.prt,
    lrts: race.lrts,
    rates: race.rates,
    tech: race.tech,
    ...(race.rates8 ? { rates8: race.rates8 } : {}),
    ...(race.tech8 ? { tech8: race.tech8 } : {}),
    name: race.name,
  }, rules.registry.config);
  if (!mapped.ok) throw new TurnError(400, "race", mapped.message);
  return { ...mapped.profile, slowTech };
}

function contextOf(player: PlayerState): DesignContext {
  return {
    techLevels: { ...player.research.level },
    prt: prtOf(player),
    lrts: lrtsOf(player),
    ownedMtParts: [...player.mtPartsOwned],
    raceModifiers: { ...NEUTRAL_MODIFIERS },
  };
}

function prtOf(player: PlayerState): string {
  return raceFromJson(player.race).prt;
}

function lrtsOf(player: PlayerState): string[] {
  return [...raceFromJson(player.race).lrts];
}

function playerOf(state: GameState, seat: number): PlayerState {
  const player = state.players.find((item) => item.num === seat);
  if (!player) throw new TurnError(404, "seat", "Seat not found.");
  return player;
}

function readDesign(body: unknown): ShipDesign | null {
  if (!isRecord(body) || typeof body.hullId !== "string" || typeof body.name !== "string") return null;
  return body as unknown as ShipDesign;
}

function requireAccepted(result: { rejected: { messages: { message: string }[] }[] }) {
  if (result.rejected.length === 0) return;
  throw new TurnError(400, "ops", result.rejected[0]?.messages[0]?.message ?? "That order was rejected.");
}

function numberRecord(source: Record<string, unknown>, fallback: Record<ResearchField, number>): Record<ResearchField, number> {
  const next = { ...fallback };
  for (const field of FIELDS) {
    if (typeof source[field] === "number") next[field] = source[field] as number;
  }
  return next;
}

function boolRecord(source: Record<string, unknown>, fallback: Record<ResearchField, boolean>): Record<ResearchField, boolean> {
  const next = { ...fallback };
  for (const field of FIELDS) {
    if (typeof source[field] === "boolean") next[field] = source[field] as boolean;
  }
  return next;
}

function nextUnlock(level: number): number | null {
  for (const step of [10, 14, 18, 22, 26, 30, 34, 38, 42]) {
    if (step > level) return step;
  }
  return null;
}

function isAvailability(value: string | null): value is PartAvailability {
  return value === "researched" || value === "soon" || value === "locked" || value === "special";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
