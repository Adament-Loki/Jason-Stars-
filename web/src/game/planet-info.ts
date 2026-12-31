import type { Env, Minerals, PlayerView, QueueItem } from "@jason-stars/contracts";
import { starbaseStatus } from "./production";

export type PlanetStatus = "owned" | "scanned" | "contact" | "unexplored";

export type PlanetOwner = {
  name: string;
  color: string | null;
};

export type PlanetInfo = {
  id: string;
  status: PlanetStatus;
  name: string;
  x: number;
  y: number;
  owner: PlanetOwner;
  hab: number | null;
  immune: boolean;
  env: Env | null;
  surface: Minerals | null;
  conc: Minerals | null;
  population: number | null;
  maxPop: number | null;
  resources: number | null;
  mines: number | null;
  factories: number | null;
  defenses: number | null;
  reportYear: number | null;
  ageYears: number;
  starbase: string | null;
  queue: QueueItem[] | null;
};

const HAB_UNKNOWN = null;
const MINERAL_KT_DECIMALS = 0;

/** Display model for any planet in the player view. Hidden fields stay null. */
export function planetInfo(view: PlayerView, planetId: string): PlanetInfo | null {
  const planet = view.planets.find((item) => item.id === planetId);
  if (!planet) return null;

  if (planet.owned) {
    const derived = readDerived(view);
    const stats = derived.planets[planet.id];
    return {
      id: planet.id,
      status: "owned",
      name: planet.name,
      x: planet.x,
      y: planet.y,
      owner: ownerOf(view, planet.owner, true),
      hab: derived.habForMe[planet.id] ?? HAB_UNKNOWN,
      immune: raceImmune(view),
      env: { ...planet.env },
      surface: { ...planet.surface },
      conc: { ...planet.conc },
      population: planet.population,
      maxPop: stats?.maxPop ?? null,
      resources: stats?.resources ?? null,
      mines: planet.mines,
      factories: planet.factories,
      defenses: planet.defenses,
      reportYear: view.year,
      ageYears: 0,
      starbase: ownedStarbase(view, planet.starbase),
      queue: planet.queue.map((item) => ({ ...item })),
    };
  }

  const intel = planet.intel;
  if (!intel) {
    return hiddenPlanet(planet.id, planet.name, planet.x, planet.y, "unexplored");
  }
  if (!intel.env) {
    return {
      ...hiddenPlanet(planet.id, planet.name, planet.x, planet.y, "contact"),
      reportYear: intel.reportYear,
      ageYears: Math.max(0, view.year - intel.reportYear),
    };
  }

  const derived = readDerived(view);
  return {
    id: planet.id,
    status: "scanned",
    name: planet.name,
    x: planet.x,
    y: planet.y,
    owner: ownerOf(view, intel.owner, intel.ownerKnown),
    hab: derived.habForMe[planet.id] ?? intel.habForMe ?? HAB_UNKNOWN,
    immune: raceImmune(view),
    env: { ...intel.env },
    surface: intel.surface ? roundSurface(intel.surface) : null,
    conc: intel.conc ? { ironium: intel.conc.i, boranium: intel.conc.b, germanium: intel.conc.g } : null,
    population: intel.population ?? null,
    maxPop: null,
    resources: null,
    mines: null,
    factories: null,
    defenses: intel.defensesPct ?? null,
    reportYear: intel.reportYear,
    ageYears: Math.max(0, view.year - intel.reportYear),
    starbase: intel.starbase ? intel.starbase.designName : null,
    queue: null,
  };
}

export function habitabilityLabel(hab: number | null, immune: boolean): string {
  if (immune) return "Immune";
  if (hab === null) return "—";
  if (hab >= 0) return `Habitable +${hab}%`;
  return `Hostile −${Math.abs(hab)}%`;
}

function hiddenPlanet(
  id: string,
  name: string,
  x: number,
  y: number,
  status: "contact" | "unexplored",
): PlanetInfo {
  return {
    id,
    status,
    name,
    x,
    y,
    owner: { name: "Unknown", color: null },
    hab: null,
    immune: false,
    env: null,
    surface: null,
    conc: null,
    population: null,
    maxPop: null,
    resources: null,
    mines: null,
    factories: null,
    defenses: null,
    reportYear: null,
    ageYears: 0,
    starbase: null,
    queue: null,
  };
}

function ownerOf(view: PlayerView, owner: number | null, known: boolean): PlanetOwner {
  if (!known) return { name: "Unknown", color: null };
  if (owner === null) return { name: "Uninhabited", color: null };
  const player = view.players.find((item) => item.num === owner);
  if (!player) return { name: "Unknown", color: null };
  return { name: player.name, color: player.color };
}

function ownedStarbase(view: PlayerView, starbase: { designId: string; damage: number } | null): string | null {
  if (!starbase) return null;
  const design = view.designs.own.find((item) => item.id === starbase.designId);
  return starbaseStatus(design?.name ?? "Starbase", starbase.damage);
}

function roundSurface(surface: { i: number; b: number; g: number }): Minerals {
  return {
    ironium: roundKt(surface.i),
    boranium: roundKt(surface.b),
    germanium: roundKt(surface.g),
  };
}

function roundKt(value: number): number {
  const factor = 10 ** MINERAL_KT_DECIMALS;
  return Math.round(value * factor) / factor;
}

function raceImmune(view: PlayerView): boolean {
  const immune = view.me.raceSpec.immune;
  return Array.isArray(immune) && immune.length === 3 && immune.every((flag) => flag === true);
}

function readDerived(view: PlayerView): {
  habForMe: Record<string, number>;
  planets: Record<string, { resources: number; maxPop: number }>;
} {
  const derived = view.derived ?? {};
  return {
    habForMe: isRecord(derived.habForMe) ? derived.habForMe as Record<string, number> : {},
    planets: isRecord(derived.planets) ? derived.planets as Record<string, { resources: number; maxPop: number }> : {},
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
