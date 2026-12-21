import type { FleetState, PlanetState, PlayerView, ShipDesign } from "@jason-stars/contracts";
import { boardDistance } from "@jason-stars/engine";
import { computeDesignSpec, NEUTRAL_MODIFIERS, resolveModifiers } from "@jason-stars/engine/design";
import type { RulesBundle } from "@jason-stars/engine/game/client";

export type OwnPlanet = PlanetState & { owned: true };
export type SeenPlanet = {
  id: string;
  name: string;
  x: number;
  y: number;
  owned: false;
  owner: number | null;
  ownerKnown: boolean;
  hab: number | null;
  scanned: boolean;
};

export type World = {
  view: PlayerView;
  rules: RulesBundle;
  size: { x: number; y: number };
  me: number;
  prt: string;
  lrts: string[];
  generalized: boolean;
  installations: boolean;
  owned: OwnPlanet[];
  seen: SeenPlanet[];
  fleets: Array<FleetState & { owned: true }>;
  designs: ShipDesign[];
  hab: Record<string, number>;
};

export function buildWorld(view: PlayerView, rules: RulesBundle, size: { x: number; y: number }): World {
  const prt = typeof view.me.race.prt === "string" ? view.me.race.prt : typeof view.me.raceSpec.prt === "string" ? view.me.raceSpec.prt : "";
  const lrts = Array.isArray(view.me.race.lrts)
    ? view.me.race.lrts.filter((item): item is string => typeof item === "string")
    : Array.isArray(view.me.raceSpec.lrts)
      ? view.me.raceSpec.lrts.filter((item): item is string => typeof item === "string")
      : [];
  const hab = habMap(view);
  const owned: OwnPlanet[] = [];
  const seen: SeenPlanet[] = [];
  for (const planet of view.planets) {
    if (planet.owned) owned.push(planet);
    else {
      seen.push({
        id: planet.id,
        name: planet.name,
        x: planet.x,
        y: planet.y,
        owned: false,
        owner: planet.intel?.ownerKnown ? planet.intel.owner : null,
        ownerKnown: planet.intel?.ownerKnown === true,
        hab: hab[planet.id] ?? planet.intel?.habForMe ?? null,
        scanned: planet.intel !== null,
      });
    }
  }
  return {
    view,
    rules,
    size,
    me: view.me.num,
    prt,
    lrts,
    generalized: lrts.includes("GeneralizedResearch"),
    installations: prt !== "AR",
    owned,
    seen,
    fleets: view.fleets.filter((fleet): fleet is FleetState & { owned: true } => fleet.owned),
    designs: view.designs.own,
    hab,
  };
}

export function distance(world: World, ax: number, ay: number, bx: number, by: number): number {
  return boardDistance(ax, ay, bx, by, world.size.x, world.size.y);
}

export function designOf(world: World, designId: string): ShipDesign | undefined {
  return world.designs.find((design) => design.id === designId);
}

export function hullOf(world: World, fleet: FleetState): string {
  const design = designOf(world, fleet.tokens[0]?.designId ?? "");
  return design?.hullId ?? "";
}

export function isColonizer(world: World, fleet: FleetState): boolean {
  return fleet.tokens.some((token) => {
    const design = designOf(world, token.designId);
    if (!design) return false;
    if (design.hullId === "colony-ship" || design.hullId === "mini-colony-ship") return true;
    const spec = specOf(world, design);
    return spec.utility.colonizer;
  });
}

export function isBomber(world: World, fleet: FleetState): boolean {
  return fleet.tokens.some((token) => {
    const design = designOf(world, token.designId);
    if (!design) return false;
    return design.slots.some((slot) => {
      if (!slot.partId) return false;
      return world.rules.registry.parts.get(slot.partId)?.category === "Bomb";
    });
  });
}

export function isArmed(world: World, fleet: FleetState): boolean {
  return fleet.tokens.some((token) => {
    const design = designOf(world, token.designId);
    return design ? specOf(world, design).hasWeapons || isBomber(world, fleet) : false;
  });
}

export function specOf(world: World, design: ShipDesign) {
  const lrts = world.lrts;
  const modifiers = resolveModifiers({
    techLevels: world.view.me.research.level,
    prt: world.prt,
    lrts,
    ownedMtParts: [],
    raceModifiers: { ...NEUTRAL_MODIFIERS },
  }, world.rules.designConfig.raceModifiers);
  return computeDesignSpec(design, world.rules.registry, {
    techLevels: world.view.me.research.level,
    prt: world.prt,
    lrts,
    ownedMtParts: [],
    raceModifiers: modifiers,
  }, world.rules.designConfig);
}

export function colonyHull(world: World): string {
  return world.prt === "HE" ? "mini-colony-ship" : "colony-ship";
}

export function nearestOwned(world: World, x: number, y: number): OwnPlanet | undefined {
  let best: OwnPlanet | undefined;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const planet of world.owned) {
    const dist = distance(world, x, y, planet.x, planet.y);
    if (dist < bestDist) {
      best = planet;
      bestDist = dist;
    }
  }
  return best;
}

function habMap(view: PlayerView): Record<string, number> {
  const raw = view.derived?.habForMe;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const next: Record<string, number> = {};
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === "number") next[id] = value;
  }
  return next;
}
