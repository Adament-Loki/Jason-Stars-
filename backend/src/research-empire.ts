import { defaultRace } from "@jason-stars/engine/race";
import {
  applyResearchTurn,
  effectiveTechLevel,
  FIELDS,
  focusAllocation,
  initialResearchState,
  levelCost,
  isPrimaryField,
  readAllocation,
  readLocks,
  researchProfileFromRace,
  researchView,
  buildCatalog,
  filterCatalog,
  partDetail,
  validateAllocation,
  type TreeQuery,
  type Field,
  type ResearchProfile,
  type ResearchState,
  type ResearchView,
  type TechRegistry,
} from "@jason-stars/engine/research";
import type { TechLibrary } from "./tech-library.js";

export type EmpireResult = { ok: true; view: ResearchView } | { ok: false; status: number; message: string };

export type ResearchEmpire = {
  view(): EmpireResult;
  setAllocation(body: unknown): EmpireResult;
  setRace(body: unknown): EmpireResult;
  applyTurn(): EmpireResult;
  focus(partId: string): EmpireResult;
  tree(query: TreeQuery): JsonResult;
  detail(partId: string): JsonResult;
};

export type JsonResult = { ok: true; body: unknown } | { ok: false; status: number; message: string };

export function createResearchEmpire(tech: TechLibrary): ResearchEmpire {
  let profile: ResearchProfile | null = null;
  let state: ResearchState | null = null;
  let notices: string[] = [];
  let fresh = new Set<string>();

  function ready(): { registry: TechRegistry; profile: ResearchProfile; state: ResearchState } | null {
    const registry = tech.state().registry;
    if (!registry) return null;
    if (!profile || !state) {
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
      if (!mapped.ok) return null;
      profile = mapped.profile;
      state = initialResearchState({
        config: registry.config,
        startingTech: mapped.profile.startingTech,
        budgetPct: registry.config.researchBudget.defaultPct,
      });
    }
    return { registry, profile, state };
  }

  function present(): EmpireResult {
    const current = ready();
    if (!current) return { ok: false, status: 500, message: "The tech library is not ready." };
    return {
      ok: true,
      view: researchView({
        registry: current.registry,
        state: current.state,
        profile: current.profile,
        resourcesPerTurn: current.registry.config.demo.resourcesPerTurn,
        notices,
      }),
    };
  }

  return {
    view: present,
    setAllocation(body: unknown): EmpireResult {
      const current = ready();
      if (!current) return { ok: false, status: 500, message: "The tech library is not ready." };
      const record = asRecord(body);
      if (!record || typeof record.budgetPct !== "number") {
        return { ok: false, status: 400, message: "Research budget must be a number." };
      }
      if (current.profile.generalized) {
        if (record.allocation !== undefined) {
          return {
            ok: false,
            status: 400,
            message: "Generalized Research fixes the field split. Change the primary field instead.",
          };
        }
        const checked = validateAllocation({
          allocation: null,
          budgetPct: record.budgetPct,
          config: current.registry.config,
          generalized: true,
          locks: current.state.locks,
          previous: current.state.allocation,
          previousLocks: current.state.locks,
        });
        if (!checked.ok) return { ok: false, status: 400, message: checked.message };
        if (record.grPrimary !== undefined && !isPrimaryField(record.grPrimary)) {
          return { ok: false, status: 400, message: "Unknown research field." };
        }
        state = {
          ...current.state,
          budgetPct: record.budgetPct,
          grPrimary: isPrimaryField(record.grPrimary) ? record.grPrimary : current.state.grPrimary,
        };
        return present();
      }
      const allocation = readAllocation(record.allocation);
      if (!allocation) return { ok: false, status: 400, message: "Allocation must include every field." };
      const locks = readLocks(record.locks, current.state.locks);
      if (!locks) return { ok: false, status: 400, message: "Each field lock must be true or false." };
      const checked = validateAllocation({
        allocation,
        budgetPct: record.budgetPct,
        config: current.registry.config,
        generalized: false,
        locks,
        previous: current.state.allocation,
        previousLocks: current.state.locks,
      });
      if (!checked.ok) return { ok: false, status: 400, message: checked.message };
      state = { ...current.state, budgetPct: record.budgetPct, allocation, locks };
      return present();
    },
    setRace(body: unknown): EmpireResult {
      const current = ready();
      if (!current) return { ok: false, status: 500, message: "The tech library is not ready." };
      const record = asRecord(body);
      if (!record || typeof record.prt !== "string" || !Array.isArray(record.lrts) || !Array.isArray(record.rates) || !Array.isArray(record.tech)) {
        return { ok: false, status: 400, message: "Race research settings are incomplete." };
      }
      const rates8 = readNumberMap(record.rates8);
      const tech8 = readNumberMap(record.tech8);
      const mapped = researchProfileFromRace(
        {
          prt: record.prt,
          lrts: record.lrts.filter((item): item is string => typeof item === "string"),
          rates: record.rates.filter((item): item is number => typeof item === "number"),
          tech: record.tech.filter((item): item is number => typeof item === "number"),
          ...(typeof record.name === "string" ? { name: record.name } : {}),
          ...(rates8 ? { rates8 } : {}),
          ...(tech8 ? { tech8 } : {}),
        },
        current.registry.config,
      );
      if (!mapped.ok) return { ok: false, status: 400, message: mapped.message };
      profile = mapped.profile;
      state = initialResearchState({
        config: current.registry.config,
        startingTech: mapped.profile.startingTech,
        budgetPct: current.state.budgetPct,
        grPrimary: current.state.grPrimary,
      });
      notices = [];
      fresh = new Set();
      return present();
    },
    applyTurn(): EmpireResult {
      const current = ready();
      if (!current) return { ok: false, status: 500, message: "The tech library is not ready." };
      const turned = applyResearchTurn({
        state: current.state,
        resources: current.registry.config.demo.resourcesPerTurn,
        config: current.registry.config,
        costs: current.registry.costs,
        factors: current.profile.factors,
        slowTech: current.profile.slowTech,
        generalized: current.profile.generalized,
        prt: current.profile.prt,
        parts: [...current.registry.parts.values()],
      });
      state = turned.state;
      notices = turned.events.map((event) =>
        event.type === "level" ? `${label(event.field)} reached level ${event.level}.` : `${event.name} is researched.`,
      );
      fresh = new Set(turned.events.filter((event) => event.type === "unlock").map((event) => event.partId));
      return present();
    },
    tree(query: TreeQuery): JsonResult {
      const current = ready();
      if (!current) return { ok: false, status: 500, message: "The tech library is not ready." };
      const parts = filterCatalog(
        buildCatalog({ registry: current.registry, profile: current.profile, state: current.state, fresh }),
        query,
      );
      return {
        ok: true,
        body: { schema: "researchTree", levels: current.state.level, parts, notices },
      };
    },
    detail(partId: string): JsonResult {
      const current = ready();
      if (!current) return { ok: false, status: 500, message: "The tech library is not ready." };
      const detail = partDetail({
        registry: current.registry,
        profile: current.profile,
        state: current.state,
        partId,
        fresh,
      });
      if (!detail) return { ok: false, status: 404, message: "Unknown part." };
      return { ok: true, body: { schema: "researchPart", part: detail } };
    },
    focus(partId: string): EmpireResult {
      const current = ready();
      if (!current) return { ok: false, status: 500, message: "The tech library is not ready." };
      const part = current.registry.parts.get(partId);
      if (!part) return { ok: false, status: 404, message: "Unknown part." };
      if (part.mtOnly || (current.registry.config.mysteryTraderOnly && part.acquisition === "mysteryTrader")) {
        return { ok: false, status: 400, message: "That part is not researchable." };
      }
      const required = effectiveTechLevel(part, current.profile.prt);
      const missing = missingCosts(current, required);
      if (current.profile.generalized) {
        const primary = FIELDS.reduce((best, field) => (missing[field] > missing[best] ? field : best), "energy" as Field);
        state = { ...current.state, grPrimary: primary };
        return present();
      }
      state = {
        ...current.state,
        allocation: focusAllocation(missing, current.state.locks, current.state.allocation),
      };
      return present();
    },
  };
}

function missingCosts(
  current: { registry: TechRegistry; state: ResearchState; profile: ResearchProfile },
  required: Record<Field, number>,
): Record<Field, number> {
  const missing = { energy: 0, weapons: 0, propulsion: 0, construction: 0, electronics: 0, biotechnology: 0, miniaturization: 0, planetary: 0 };
  for (const field of FIELDS) {
    let level = current.state.level[field];
    let progress = current.state.progress[field];
    let total = FIELDS.reduce((sum, name) => sum + current.state.level[name], 0);
    while (level < (required[field] ?? 0)) {
      const cost = costOf(current, field, level + 1, total);
      missing[field] += Math.max(0, cost - progress);
      progress = 0;
      level += 1;
      total += 1;
    }
  }
  return missing;
}

function costOf(
  current: { registry: TechRegistry; profile: ResearchProfile },
  field: Field,
  nextLevel: number,
  totalLevels: number,
): number {
  return levelCost({
    costs: current.registry.costs,
    config: current.registry.config,
    nextLevel,
    totalLevels,
    factor: current.profile.factors[field],
    slowTech: current.profile.slowTech,
  });
}

function label(field: Field): string {
  if (field === "planetary") return "Planetary/Orbital";
  return field.charAt(0).toUpperCase() + field.slice(1);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function readNumberMap(value: unknown): Record<string, number> | null {
  const record = asRecord(value);
  if (!record) return null;
  const out: Record<string, number> = {};
  for (const [key, item] of Object.entries(record)) {
    if (typeof item === "number" && Number.isFinite(item)) out[key] = item;
  }
  return out;
}
