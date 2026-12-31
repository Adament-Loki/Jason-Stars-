import type {
  BattlePlan,
  DesignIntel,
  FleetIntel,
  FleetState,
  GameEvent,
  GameState,
  HazardIntel,
  Minefield,
  MineralPacket,
  PlanetIntel,
  PlanetState,
  PlayerView,
  ResearchState,
  Salvage,
  ShipDesign,
} from "@jason-stars/contracts";
import { NEUTRAL_MODIFIERS } from "../design/availability.js";
import { designCap } from "../design/caps.js";
import { computeDesignSpec } from "../design/spec.js";
import { planetHabitability, type HabitabilityInput } from "../race/hab.js";
import { raceSigilIndex } from "../race/race.js";
import { planetMaxPopulation, resourcesPerYear } from "./formulas/economy.js";
import { lrtsOf, prtOf } from "./race-rules.js";
import type { RulesBundle } from "./rules.js";
import { designSpecs, scanSources } from "./scan.js";

export type ViewOptions = {
  gameId?: string;
  draft?: { applied: boolean; draftVersion: number; submitted: boolean };
  includeDerived?: boolean;
  events?: readonly GameEvent[];
};

/** The only player-facing read of GameState. Fields are copied one by one. */
export function projectView(state: GameState, seatNum: number, rules: RulesBundle, options: ViewOptions = {}): PlayerView {
  const player = state.players.find((item) => item.num === seatNum);
  if (!player) throw new Error(`seat ${seatNum} is not in this game`);
  const seat = state.seats.find((item) => item.num === seatNum);
  const intel = player.intel;
  const view: PlayerView = {
    schema: "playerView",
    schemaVersion: 1,
    gameId: options.gameId ?? state.settingsHash,
    year: state.year,
    stateVersion: state.stateVersion,
    rulesVersion: state.rulesVersion,
    me: {
      num: player.num,
      race: copyRace(player.race),
      raceSpec: copyRecord(player.raceSpec),
      research: copyResearch(player.research),
      relations: copyRelations(player.relations),
      battlePlans: player.battlePlans.map((plan) => copyPlan(plan)),
      designSlots: designSlots(state, rules, player.num, player.research.level.construction),
      stats: { score: player.stats.score, rank: player.stats.rank },
    },
    players: [...state.players]
      .sort((left, right) => left.num - right.num)
      .map((other) => {
        const otherSeat = state.seats.find((item) => item.num === other.num);
        const raceName = typeof other.race.name === "string" ? other.race.name : other.name;
        return {
          num: other.num,
          name: other.name,
          raceName,
          color: otherSeat?.color ?? seat?.color ?? "#88aaff",
          status: other.status,
          score: other.stats.score,
        };
      }),
    planets: [...state.planets]
      .sort((left, right) => left.id.localeCompare(right.id))
      .map((planet) => (planet.owner === seatNum ? ownedPlanet(planet) : foreignPlanet(planet, intel.planets[planet.id] ?? null, player))),
    fleets: [
      ...[...state.fleets]
        .filter((fleet) => fleet.owner === seatNum)
        .sort((left, right) => left.id.localeCompare(right.id))
        .map((fleet) => ownedFleet(fleet)),
      ...intel.fleets
        .filter((fleet) => fleet.owner !== seatNum)
        .slice()
        .sort((left, right) => left.id.localeCompare(right.id))
        .map((fleet) => foreignFleet(fleet)),
    ],
    designs: {
      own: state.designs
        .filter((design) => design.empireId === String(seatNum))
        .slice()
        .sort((left, right) => left.id.localeCompare(right.id))
        .map((design) => copyDesign(design)),
      intel: Object.values(intel.designs)
        .filter((design) => design.owner !== seatNum)
        .sort((left, right) => left.id.localeCompare(right.id))
        .map((design) => copyDesignIntel(design)),
    },
    minefields: viewMinefields(state, seatNum),
    wormholes: Object.entries(intel.wormholes)
      .sort((left, right) => left[0].localeCompare(right[0]))
      .map(([id, row]) => {
        const item: PlayerView["wormholes"][number] = { id };
        if (row.a) item.a = { x: row.a.x, y: row.a.y };
        if (row.b) item.b = { x: row.b.x, y: row.b.y };
        if (row.stability) item.stability = row.stability;
        return item;
      }),
    packets: intel.packets.map((packet) => copyPacket(packet)),
    salvage: intel.salvage.map((pile) => copySalvage(pile)),
    hazards: Object.values(intel.hazards ?? {})
      .sort((left, right) => left.id.localeCompare(right.id))
      .map((hazard) => copyHazard(hazard)),
    sensors: scanSources(state, rules, designSpecs(state, rules), seatNum).map((source) => ({
      x: source.x,
      y: source.y,
      range: source.range,
      penRange: source.penRange,
    })),
    mysteryTraders: (state.mysteryTrader?.traders ?? [])
      .slice()
      .sort((left, right) => left.id.localeCompare(right.id))
      .map((trader) => ({
        id: trader.id,
        num: trader.num,
        x: trader.x,
        y: trader.y,
        destination: { x: trader.destination.x, y: trader.destination.y },
        warp: trader.warp,
      })),
    messages: (options.events ?? [])
      .filter((event) => event.audience === "all" || event.audience.includes(seatNum))
      .map((event) => copyEvent(event)),
    battles: state.battles
      .filter((battle) => battle.audiences.includes(seatNum))
      .slice()
      .sort((left, right) => left.id.localeCompare(right.id))
      .map((battle) => ({ id: battle.id, location: battle.locationId })),
    draft: options.draft
      ? { applied: options.draft.applied, draftVersion: options.draft.draftVersion, submitted: options.draft.submitted }
      : { applied: false, draftVersion: 0, submitted: false },
  };
  if (options.includeDerived) view.derived = derivedOf(view, player, state, rules);
  return view;
}

function viewMinefields(state: GameState, seatNum: number): PlayerView["minefields"] {
  const player = state.players.find((item) => item.num === seatNum);
  const rows: PlayerView["minefields"] = [];
  for (const field of [...state.minefields].sort((left, right) => left.id.localeCompare(right.id))) {
    if (field.owner === seatNum) rows.push(copyMinefield(field));
  }
  if (!player) return rows;
  for (const [id, row] of Object.entries(player.intel.minefields).sort((left, right) => left[0].localeCompare(right[0]))) {
    if (row.owner === seatNum) continue;
    if (rows.some((item) => "mines" in item && item.id === id)) continue;
    rows.push({
      id,
      owner: row.owner,
      x: row.x,
      y: row.y,
      radius: row.radius,
      kind: row.kind,
      seenYear: row.seenYear,
    });
  }
  return rows;
}

function ownedPlanet(planet: PlanetState): PlanetState & { owned: true } {
  return {
    id: planet.id,
    name: planet.name,
    x: planet.x,
    y: planet.y,
    homeworld: planet.homeworld,
    owner: planet.owner,
    env: { grav: planet.env.grav, temp: planet.env.temp, rad: planet.env.rad },
    baseEnv: { grav: planet.baseEnv.grav, temp: planet.baseEnv.temp, rad: planet.baseEnv.rad },
    conc: { ironium: planet.conc.ironium, boranium: planet.conc.boranium, germanium: planet.conc.germanium },
    surface: { ironium: planet.surface.ironium, boranium: planet.surface.boranium, germanium: planet.surface.germanium },
    population: planet.population,
    factories: planet.factories,
    mines: planet.mines,
    defenses: planet.defenses,
    scanner: planet.scanner,
    starbase: planet.starbase ? { designId: planet.starbase.designId, damage: planet.starbase.damage } : null,
    queue: planet.queue.map((item) => copyQueue(item)),
    leftoverToResearch: planet.leftoverToResearch,
    packetTarget: planet.packetTarget ? { planetId: planet.packetTarget.planetId, warp: planet.packetTarget.warp } : null,
    routeTarget: planet.routeTarget,
    terraformedDelta: { grav: planet.terraformedDelta.grav, temp: planet.terraformedDelta.temp, rad: planet.terraformedDelta.rad },
    bombedThisYear: planet.bombedThisYear,
    settledYear: planet.settledYear,
    mineYears: { ironium: planet.mineYears.ironium, boranium: planet.mineYears.boranium, germanium: planet.mineYears.germanium },
    owned: true,
  };
}

function foreignPlanet(
  planet: PlanetState,
  intel: PlanetIntel | null,
  player: GameState["players"][number],
): { id: string; name: string; x: number; y: number; owned: false; intel: PlanetIntel | null } {
  return {
    id: planet.id,
    name: planet.name,
    x: planet.x,
    y: planet.y,
    owned: false,
    intel: intel ? copyPlanetIntel(intel, player) : null,
  };
}

function ownedFleet(fleet: FleetState): FleetState & { owned: true } {
  return {
    id: fleet.id,
    owner: fleet.owner,
    name: fleet.name,
    num: fleet.num,
    x: fleet.x,
    y: fleet.y,
    orbiting: fleet.orbiting,
    tokens: fleet.tokens.map((token) => ({
      designId: token.designId,
      quantity: token.quantity,
      damagedQuantity: token.damagedQuantity,
      damagePerShip: token.damagePerShip,
    })),
    cargo: {
      ironium: fleet.cargo.ironium,
      boranium: fleet.cargo.boranium,
      germanium: fleet.cargo.germanium,
      colonists: fleet.cargo.colonists,
    },
    fuel: fleet.fuel,
    waypoints: fleet.waypoints.map((waypoint) => ({
      target: copyTarget(waypoint.target),
      warp: waypoint.warp,
      task: copyTask(waypoint.task),
    })),
    battlePlanId: fleet.battlePlanId,
    repeatOrders: fleet.repeatOrders,
    heading: fleet.heading ? { dx: fleet.heading.dx, dy: fleet.heading.dy, warp: fleet.heading.warp } : null,
    age: fleet.age,
    idleTurns: fleet.idleTurns,
    owned: true,
  };
}

function foreignFleet(fleet: FleetIntel): FleetIntel & { owned: false } {
  return {
    id: fleet.id,
    owner: fleet.owner,
    x: fleet.x,
    y: fleet.y,
    heading: fleet.heading ? { dx: fleet.heading.dx, dy: fleet.heading.dy, warp: fleet.heading.warp } : null,
    designs: fleet.designs.map((design) => ({ designId: design.designId, count: design.count })),
    massKt: fleet.massKt,
    owned: false,
  };
}

function copyPlanetIntel(intel: PlanetIntel, player: GameState["players"][number]): PlanetIntel {
  const row: PlanetIntel = {
    planetId: intel.planetId,
    reportYear: intel.reportYear,
    owner: intel.owner,
    ownerKnown: intel.ownerKnown,
  };
  if (intel.env) {
    row.env = { grav: intel.env.grav, temp: intel.env.temp, rad: intel.env.rad };
    row.habForMe = planetHabitability(raceHab(player), [intel.env.grav, intel.env.temp, intel.env.rad]);
  }
  if (intel.conc) row.conc = { i: intel.conc.i, b: intel.conc.b, g: intel.conc.g };
  if (intel.surface) row.surface = { i: intel.surface.i, b: intel.surface.b, g: intel.surface.g };
  if (intel.population !== undefined) row.population = intel.population;
  if (intel.starbase) row.starbase = { designName: intel.starbase.designName, hullId: intel.starbase.hullId };
  if (intel.defensesPct !== undefined) row.defensesPct = intel.defensesPct;
  return row;
}

function copyDesign(design: ShipDesign): ShipDesign {
  return {
    id: design.id,
    empireId: design.empireId,
    kind: design.kind,
    name: design.name,
    notes: design.notes,
    hullId: design.hullId,
    imageIndex: design.imageIndex,
    slots: design.slots.map((slot) => ({ slotIndex: slot.slotIndex, partId: slot.partId, quantity: slot.quantity })),
    version: design.version,
    createdTurn: design.createdTurn,
    libraryVersion: design.libraryVersion,
    ownerKind: design.ownerKind,
    obsolete: design.obsolete,
  };
}

function copyDesignIntel(design: DesignIntel): DesignIntel {
  return {
    id: design.id,
    owner: design.owner,
    name: design.name,
    hullId: design.hullId,
    slots: design.slots
      ? design.slots.map((slot) => ({ slotIndex: slot.slotIndex, partId: slot.partId, quantity: slot.quantity }))
      : null,
  };
}

function copyMinefield(field: Minefield): Minefield {
  return {
    id: field.id,
    owner: field.owner,
    kind: field.kind,
    x: field.x,
    y: field.y,
    mines: field.mines,
    detonating: field.detonating,
  };
}

function copyPacket(packet: MineralPacket): MineralPacket {
  return {
    id: packet.id,
    owner: packet.owner,
    x: packet.x,
    y: packet.y,
    destPlanetId: packet.destPlanetId,
    warp: packet.warp,
    driverWarp: packet.driverWarp,
    cargo: { i: packet.cargo.i, b: packet.cargo.b, g: packet.cargo.g },
    launchedYear: packet.launchedYear,
  };
}

function copySalvage(pile: Salvage): Salvage {
  return {
    id: pile.id,
    owner: pile.owner,
    x: pile.x,
    y: pile.y,
    cargo: { i: pile.cargo.i, b: pile.cargo.b, g: pile.cargo.g },
    createdYear: pile.createdYear,
  };
}

function copyHazard(hazard: HazardIntel): HazardIntel {
  return {
    id: hazard.id,
    kind: hazard.kind,
    x: hazard.x,
    y: hazard.y,
    radius: hazard.radius,
    firstSeenYear: hazard.firstSeenYear,
    lastSeenYear: hazard.lastSeenYear,
    stale: hazard.stale,
  };
}

function copyEvent(event: GameEvent): GameEvent {
  return {
    seq: event.seq,
    year: event.year,
    type: event.type,
    audience: event.audience === "all" ? "all" : event.audience.slice(),
    payload: copyRecord(event.payload),
  };
}

function copyResearch(research: ResearchState): ResearchState {
  return JSON.parse(JSON.stringify(research)) as ResearchState;
}

function copyPlan(plan: BattlePlan): BattlePlan {
  return JSON.parse(JSON.stringify(plan)) as BattlePlan;
}

function copyRace(race: GameState["players"][number]["race"]): GameState["players"][number]["race"] {
  return JSON.parse(JSON.stringify(race)) as GameState["players"][number]["race"];
}

function copyRecord(value: Record<string, unknown>): Record<string, unknown> {
  return JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
}

function copyRelations(relations: GameState["players"][number]["relations"]): GameState["players"][number]["relations"] {
  const out: GameState["players"][number]["relations"] = {};
  for (const [key, value] of Object.entries(relations)) out[key] = value;
  return out;
}

function copyQueue(item: PlanetState["queue"][number]): PlanetState["queue"][number] {
  return JSON.parse(JSON.stringify(item)) as PlanetState["queue"][number];
}

function copyTarget(target: FleetState["waypoints"][number]["target"]): FleetState["waypoints"][number]["target"] {
  if (target.kind === "planet") return { kind: "planet", id: target.id };
  if (target.kind === "fleet") return { kind: "fleet", id: target.id };
  if (target.kind === "space") return { kind: "space", x: target.x, y: target.y };
  if (target.kind === "wormhole") return { kind: "wormhole", id: target.id, end: target.end };
  return { kind: "mysteryTrader" };
}

function copyTask(task: FleetState["waypoints"][number]["task"]): FleetState["waypoints"][number]["task"] {
  return JSON.parse(JSON.stringify(task)) as FleetState["waypoints"][number]["task"];
}

function designSlots(state: GameState, rules: RulesBundle, seatNum: number, construction: number): { ship: [number, number]; starbase: [number, number] } {
  const own = state.designs.filter((design) => design.empireId === String(seatNum));
  return {
    ship: [own.filter((design) => design.kind === "ship").length, designCap(rules.designConfig, "ship", construction)],
    starbase: [own.filter((design) => design.kind === "starbase").length, designCap(rules.designConfig, "starbase", construction)],
  };
}

function derivedOf(
  view: PlayerView,
  player: GameState["players"][number],
  state: GameState,
  rules: RulesBundle,
): Record<string, unknown> {
  const hab: Record<string, number> = {};
  const planets: Record<string, { resources: number; maxPop: number }> = {};
  for (const planet of view.planets) {
    if (planet.owned) {
      hab[planet.id] = planetHabitability(raceHab(player), [planet.env.grav, planet.env.temp, planet.env.rad]);
      const stored = state.planets.find((item) => item.id === planet.id);
      if (stored) {
        const maxPop = planetMaxPopulation(player, stored, starbasePop(state, player, stored, rules), rules.gameConfig.economy);
        planets[planet.id] = {
          maxPop,
          resources: resourcesPerYear(player, stored, maxPop, rules.gameConfig.economy),
        };
      }
    } else if (planet.intel?.habForMe !== undefined) hab[planet.id] = planet.intel.habForMe;
  }
  return {
    habForMe: hab,
    planets,
    productionTemplates: player.productionTemplates.map((template) => ({
      id: template.id,
      name: template.name,
      items: template.items.map((item) => ({ ...item })),
    })),
    nextConstructionUnlock: nextConstructionUnlock(player.research.level.construction),
    lockedRelations: state.initialDiplomacy.relations
      .filter((row) => row.from === player.num && row.locked)
      .map((row) => row.to),
    playerSigils: Object.fromEntries(state.players.map((other) => {
      const portrait = typeof other.race.portrait === "number" ? other.race.portrait : 0;
      const sigil = other.race.sigil === null || typeof other.race.sigil === "number" ? other.race.sigil : null;
      return [String(other.num), raceSigilIndex(sigil, portrait)];
    })),
    gameStatus: state.status,
    winners: [...state.winners],
  };
}

function starbasePop(
  state: GameState,
  player: GameState["players"][number],
  planet: GameState["planets"][number],
  rules: RulesBundle,
): number {
  if (!planet.starbase) return 0;
  const design = state.designs.find((item) => item.id === planet.starbase?.designId);
  if (!design) return 0;
  return computeDesignSpec(design, rules.registry, {
    techLevels: { ...player.research.level },
    prt: prtOf(player),
    lrts: lrtsOf(player),
    ownedMtParts: [...player.mtPartsOwned],
    raceModifiers: { ...NEUTRAL_MODIFIERS },
  }, rules.designConfig).utility.maxPopulation;
}

function nextConstructionUnlock(level: number): number | null {
  for (const step of [10, 14, 18, 22, 26, 30, 34, 38, 42]) {
    if (step > level) return step;
  }
  return null;
}

function raceHab(player: GameState["players"][number]): HabitabilityInput {
  return {
    lo: triple(player.raceSpec.habLo),
    hi: triple(player.raceSpec.habHi),
    imm: flags(player.raceSpec.immune),
  };
}

function triple(value: unknown): [number, number, number] {
  if (!Array.isArray(value) || value.length < 3) return [0, 0, 0];
  return [numberAt(value, 0), numberAt(value, 1), numberAt(value, 2)];
}

function flags(value: unknown): [boolean, boolean, boolean] {
  if (!Array.isArray(value) || value.length < 3) return [false, false, false];
  return [value[0] === true, value[1] === true, value[2] === true];
}

function numberAt(value: readonly unknown[], index: number): number {
  const item = value[index];
  return typeof item === "number" ? item : 0;
}
