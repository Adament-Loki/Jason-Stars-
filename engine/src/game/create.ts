import type {
  BattlePlan,
  DesignContext,
  FleetState,
  GameSettings,
  GameState,
  InitialDiplomacy,
  Minerals,
  Planet,
  PlanetIntel,
  PlanetState,
  PlayerIntel,
  PlayerState,
  Relation,
  Seat,
  ShipDesign,
  Universe,
} from "@jason-stars/contracts";
import { boardDistance } from "../board.js";
import { canonicalJson } from "../battle/seed.js";
import { NEUTRAL_MODIFIERS } from "../design/availability.js";
import { computeDesignSpec } from "../design/spec.js";
import { starterDesigns } from "../design/starters.js";
import { sha256Hex } from "../design/sha256.js";
import { evenAllocation, normalizedGrWeights } from "../research/allocate.js";
import { FIELDS, type Field } from "../research/fields.js";
import type { TechRegistry } from "../research/library.js";
import { researchProfileFromRace } from "../research/profile.js";
import { initialResearchState } from "../research/turn.js";
import { axisCentre, planetHabitability, type HabitabilityInput } from "../race/hab.js";
import { populationModifiers } from "../race/growth.js";
import { balance } from "../race/points.js";
import { raceFromJson, type Race } from "../race/race.js";
import { validate } from "../race/rules.js";
import type { RulesBundle } from "./rules.js";
import { scanState } from "./scan.js";

export const ENGINE_VERSION = "e7";

const ZERO: Minerals = { ironium: 0, boranium: 0, germanium: 0 };
const ZERO_ENV = { grav: 0, temp: 0, rad: 0 };

export function createGame(input: {
  settings: GameSettings;
  seats: readonly Seat[];
  initialDiplomacy: InitialDiplomacy;
  universe: Universe;
  rules: RulesBundle;
}): GameState {
  const seats = [...input.seats].sort((left, right) => left.num - right.num);
  const homeworlds = input.universe.planets.filter((planet) => planet.homeworld).sort((left, right) => planetOrder(left.id) - planetOrder(right.id));
  if (homeworlds.length !== seats.length) {
    throw new Error(`expected ${seats.length} homeworlds and found ${homeworlds.length}`);
  }
  const start = input.rules.gameConfig.start;
  const mode = input.settings.startMode === "accelerated" ? start.accelerated : start.normal;
  const surfaceEach = input.settings.startMode === "accelerated"
    ? Math.floor(start.surfaceKt * start.accelerated.surfaceMultiplier)
    : start.surfaceKt;
  const surface: Minerals = { ironium: surfaceEach, boranium: surfaceEach, germanium: surfaceEach };
  const year = input.rules.gameConfig.startYear;
  const planets = input.universe.planets.map((planet) => blankPlanet(planet));
  const designs: ShipDesign[] = [];
  const fleets: FleetState[] = [];
  const players: PlayerState[] = [];
  let nextDesign = 1;
  let nextFleet = 1;
  const claimed = new Set<string>();

  seats.forEach((seat, index) => {
    const home = homeworlds[index];
    if (!home) throw new Error(`missing homeworld for seat ${seat.num}`);
    const race = raceFromJson(seat.raceSnapshot);
    const problems = validate(race);
    if (problems.length > 0) throw new Error(problems.join("; "));
    const profileResult = researchProfileFromRace({
      prt: race.prt,
      lrts: race.lrts,
      rates: race.rates,
      tech: race.tech,
      ...(race.rates8 ? { rates8: race.rates8 } : {}),
      ...(race.tech8 ? { tech8: race.tech8 } : {}),
      name: race.name,
    }, input.rules.registry.config);
    if (!profileResult.ok) throw new Error(profileResult.message);
    const profile = profileResult.profile;
    const homeState = planets.find((planet) => planet.id === home.id);
    if (!homeState) throw new Error(`homeworld ${home.id} was not copied`);
    fitHomeworld(homeState, seat.num, race, input.settings.maxMinerals, start.concFloor, start.maxMineralsConc, surface, mode, year);
    claimed.add(homeState.id);
    const owned = [homeState];
    if (start.secondPlanetPrt.includes(race.prt)) {
      const extra = secondPlanet(planets, homeState, race, input.universe.size.x, input.universe.size.y, start.second.rangeLy, start.second.minHabPercent, claimed);
      if (extra) {
        const secondSurface = mineralsOf(start.surfaceKt);
        settle(extra, seat.num, secondSurface, start.second, year, false);
        raiseConc(extra, input.settings.maxMinerals, start.concFloor, start.maxMineralsConc);
        claimed.add(extra.id);
        owned.push(extra);
      }
    }
    const ctx = designContext(profile.startingTech, race);
    const built = playerDesigns(input.rules.registry, ctx, input.rules.designConfig, race, start, seat.num, nextDesign);
    nextDesign += built.length;
    designs.push(...built);
    const starbase = built.find((design) => design.kind === "starbase");
    if (starbase) {
      for (const planet of owned) planet.starbase = { designId: starbase.id, damage: 0 };
    }
    const ships = built.filter((design) => design.kind === "ship" && !(race.prt === "HE" && design.hullId === "colony-ship"));
    for (const design of ships) {
      const spec = computeDesignSpec(design, input.rules.registry, ctx, input.rules.designConfig);
      const fleetNum = fleets.filter((fleet) => fleet.owner === seat.num).length + 1;
      fleets.push(fleetAt(homeState, seat.num, fleetNum, nextFleet, design, spec.fuelCapacity, defaultPlanId(input.rules.planTemplates)));
      nextFleet += 1;
    }
    players.push(playerState(seat, race, profile.startingTech, profile.generalized, input, owned, year, built));
  });

  const relations = relationMap(input.initialDiplomacy);
  for (const player of players) player.relations = relations.get(player.num) ?? {};
  for (const player of players) player.intel = intelFor(player, planets, players, designs, year);

  const state: GameState = {
    schema: "gameState",
    schemaVersion: 1,
    engineVersion: ENGINE_VERSION,
    rulesVersion: input.rules.hash,
    gameSeed: input.settings.seed,
    year,
    stateVersion: 0,
    size: input.universe.size,
    settingsHash: sha256Hex(new TextEncoder().encode(canonicalJson(input.settings))),
    slowTech: input.settings.slowTech,
    randomEvents: {
      schema: "randomEventSettings",
      schemaVersion: 1,
      rates: { ...input.settings.randomEvents.rates },
    },
    victory: {
      enabled: { ...input.settings.victory.enabled },
      criteriaRequired: input.settings.victory.criteriaRequired,
      minYears: input.settings.victory.minYears,
      lastPlayerStanding: true,
    },
    status: "active",
    winners: [],
    seats: seats.map((seat) => ({ ...seat })),
    initialDiplomacy: {
      schema: "initialDiplomacy",
      schemaVersion: 1,
      relations: input.initialDiplomacy.relations.map((relation) => ({ ...relation })),
    },
    players,
    planets,
    fleets,
    designs,
    minefields: [],
    packets: [],
    salvage: [],
    battles: [],
    wormholes: input.universe.wormholePairs ? input.universe.wormholePairs.map((pair) => ({ ...pair })) : [],
    mysteryTrader: input.settings.randomEvents.rates.mysteryTrader === "off" ? null : { traders: [], nextNum: 1 },
    hazards: input.universe.hazards ? input.universe.hazards.map((hazard) => ({ ...hazard })) : [],
    scheduledEvents: [],
    nextId: { fleet: nextFleet, design: nextDesign, minefield: 1, packet: 1, salvage: 1, battle: 1 },
  };
  scanState(state, input.rules);
  return state;
}

function playerDesigns(
  registry: TechRegistry,
  ctx: DesignContext,
  config: RulesBundle["designConfig"],
  race: Race,
  start: RulesBundle["gameConfig"]["start"],
  owner: number,
  nextDesign: number,
): ShipDesign[] {
  const starters = starterDesigns(registry, ctx, config).filter((design) => !(race.prt === "HE" && design.hullId === "colony-ship"));
  return starters.map((design, index) => {
    let next = { ...design, id: `d${nextDesign + index}`, empireId: String(owner), slots: design.slots.map((slot) => ({ ...slot })) };
    if (race.prt === "HE" && next.hullId === "mini-colony-ship") {
      next = forcePart(next, registry, "Engine", start.heEnginePartId, true);
      next = forcePart(next, registry, "Mechanical", "colonization-module", true);
    }
    if (next.kind === "starbase") {
      const partId = race.prt === "JoAT" ? start.joatOrbitalPartId : race.prt === "WM" ? start.wmOrbitalPartId : "";
      if (partId) next = forcePart(next, registry, "OrbitalElectrical", partId, false);
    }
    return next;
  });
}

function forcePart(design: ShipDesign, registry: TechRegistry, slotType: string, partId: string, useCount: boolean): ShipDesign {
  const hull = registry.hulls.get(design.hullId);
  const part = registry.parts.get(partId);
  if (!hull || !part) return design;
  const slots = design.slots.map((slot) => ({ ...slot }));
  for (let index = 0; index < hull.slots.length; index += 1) {
    const slot = hull.slots[index];
    if (!slot || slot.type !== slotType) continue;
    const quantity = useCount ? slot.count : 1;
    const existing = slots.find((item) => item.slotIndex === index);
    if (existing) existing.partId = part.id;
    else slots.push({ slotIndex: index, partId: part.id, quantity });
  }
  return { ...design, slots };
}

function playerState(
  seat: Seat,
  race: Race,
  startingTech: Record<Field, number>,
  generalized: boolean,
  input: { settings: GameSettings; rules: RulesBundle },
  owned: readonly PlanetState[],
  year: number,
  designs: readonly ShipDesign[],
): PlayerState {
  let grPrimary: Field = "energy";
  if (generalized) {
    for (const field of FIELDS) {
      if (startingTech[field] > startingTech[grPrimary]) grPrimary = field;
    }
  }
  const allocation = generalized && input.rules.registry.config.generalizedResearch.grNormalizeTo100
    ? normalizedGrWeights(input.rules.registry.config, grPrimary)
    : evenAllocation();
  const research = initialResearchState({
    config: input.rules.registry.config,
    startingTech,
    budgetPct: input.rules.registry.config.researchBudget.defaultPct,
    allocation,
    grPrimary,
  });
  if (generalized) {
    for (const field of FIELDS) research.locks[field] = true;
  }
  const factors = populationModifiers(race);
  const ships: Record<string, number> = {};
  for (const design of designs) {
    if (design.kind !== "ship" || (race.prt === "HE" && design.hullId === "colony-ship")) continue;
    ships[design.hullId] = (ships[design.hullId] ?? 0) + 1;
  }
  return {
    num: seat.num,
    name: race.name,
    race: { ...seat.raceSnapshot },
    raceSpec: {
      prt: race.prt,
      lrts: [...race.lrts],
      habLo: [...race.lo],
      habHi: [...race.hi],
      immune: [...race.imm],
      livesOnStarbases: race.prt === "AR",
      secondPlanet: input.rules.gameConfig.start.secondPlanetPrt.includes(race.prt),
      growthNum: factors.growthNum,
      growthDen: factors.growthDen,
      maxPopNum: factors.maxPopNum,
      maxPopDen: factors.maxPopDen,
      balance: balance(race),
    },
    research,
    relations: {},
    battlePlans: input.rules.planTemplates.map((plan) => copyPlan(plan)),
    productionTemplates: [],
    designSlotBonus: { ship: 0, starbase: 0 },
    mtPartsOwned: [],
    techGainedFromBattle: [],
    intel: emptyIntel(),
    stats: {
      score: 0,
      rank: seat.num,
      resources: 0,
      planets: owned.length,
      ships,
      techSum: FIELDS.reduce((sum, field) => sum + (research.level[field] ?? 0), 0),
    },
    status: "active",
    achievedVictory: false,
  };
}

function fitHomeworld(
  planet: PlanetState,
  owner: number,
  race: Race,
  maxMinerals: boolean,
  floor: number,
  cap: number,
  surface: Minerals,
  stock: { population: number; factories: number; mines: number; defenses: number; scanner: boolean },
  year: number,
): void {
  planet.env = {
    grav: race.imm[0] ? planet.baseEnv.grav : axisCentre(race.lo[0] ?? 0, race.hi[0] ?? 0),
    temp: race.imm[1] ? planet.baseEnv.temp : axisCentre(race.lo[1] ?? 0, race.hi[1] ?? 0),
    rad: race.imm[2] ? planet.baseEnv.rad : axisCentre(race.lo[2] ?? 0, race.hi[2] ?? 0),
  };
  raiseConc(planet, maxMinerals, floor, cap);
  const ar = race.prt === "AR";
  settle(planet, owner, surface, ar
    ? { population: stock.population, factories: 0, mines: 0, defenses: 0, scanner: false }
    : stock, year, true);
}

function settle(
  planet: PlanetState,
  owner: number,
  surface: Minerals,
  stock: { population: number; factories: number; mines: number; defenses: number; scanner: boolean },
  year: number,
  home: boolean,
): void {
  planet.owner = owner;
  planet.homeworld = home ? planet.homeworld : false;
  planet.surface = { ...surface };
  planet.population = stock.population;
  planet.factories = stock.factories;
  planet.mines = stock.mines;
  planet.defenses = stock.defenses;
  planet.scanner = stock.scanner;
  planet.settledYear = year;
}

function raiseConc(planet: PlanetState, maxMinerals: boolean, floor: number, cap: number): void {
  const value = (current: number) => maxMinerals ? cap : Math.max(current, floor);
  planet.conc = { ironium: value(planet.conc.ironium), boranium: value(planet.conc.boranium), germanium: value(planet.conc.germanium) };
}

function secondPlanet(
  planets: readonly PlanetState[],
  home: PlanetState,
  race: Race,
  width: number,
  height: number,
  rangeLy: number,
  minHab: number,
  claimed: ReadonlySet<string>,
): PlanetState | undefined {
  let best: PlanetState | undefined;
  let bestHab = minHab - 1;
  for (const planet of planets) {
    if (planet.id === home.id || claimed.has(planet.id) || planet.homeworld) continue;
    const distance = boardDistance(home.x, home.y, planet.x, planet.y, width, height);
    if (distance > rangeLy) continue;
    const hab = planetHabitability(race as HabitabilityInput, [planet.baseEnv.grav, planet.baseEnv.temp, planet.baseEnv.rad]);
    if (hab < minHab) continue;
    if (!best || hab > bestHab || (hab === bestHab && planetOrder(planet.id) < planetOrder(best.id))) {
      best = planet;
      bestHab = hab;
    }
  }
  return best;
}

function blankPlanet(planet: Planet): PlanetState {
  return {
    id: planet.id,
    name: planet.name,
    x: planet.x,
    y: planet.y,
    homeworld: planet.homeworld,
    owner: null,
    env: { grav: planet.baseGravity, temp: planet.baseTemperature, rad: planet.baseRadiation },
    baseEnv: { grav: planet.baseGravity, temp: planet.baseTemperature, rad: planet.baseRadiation },
    conc: { ironium: planet.iron.concentration, boranium: planet.boron.concentration, germanium: planet.germanium.concentration },
    surface: { ironium: planet.iron.surfaceKt, boranium: planet.boron.surfaceKt, germanium: planet.germanium.surfaceKt },
    population: 0,
    factories: 0,
    mines: 0,
    defenses: 0,
    scanner: false,
    starbase: null,
    queue: [],
    leftoverToResearch: false,
    packetTarget: null,
    routeTarget: null,
    terraformedDelta: { ...ZERO_ENV },
    bombedThisYear: false,
    settledYear: null,
    mineYears: { ...ZERO },
  };
}

function fleetAt(planet: PlanetState, owner: number, num: number, id: number, design: ShipDesign, fuel: number, planId: string): FleetState {
  return {
    id: `f${id}`,
    owner,
    name: design.name,
    num,
    x: planet.x,
    y: planet.y,
    orbiting: planet.id,
    tokens: [{ designId: design.id, quantity: 1, damagedQuantity: 0, damagePerShip: 0 }],
    cargo: { ...ZERO, colonists: 0 },
    fuel,
    waypoints: [],
    battlePlanId: planId,
    repeatOrders: false,
    heading: null,
    age: 0,
    idleTurns: 0,
  };
}

function intelFor(player: PlayerState, planets: readonly PlanetState[], players: readonly PlayerState[], designs: readonly ShipDesign[], year: number): PlayerIntel {
  const known: Record<string, PlanetIntel> = {};
  for (const planet of planets) {
    if (planet.owner !== player.num) continue;
    const row: PlanetIntel = {
      planetId: planet.id,
      reportYear: year,
      owner: player.num,
      ownerKnown: true,
      env: { grav: planet.env.grav, temp: planet.env.temp, rad: planet.env.rad },
      conc: { i: planet.conc.ironium, b: planet.conc.boranium, g: planet.conc.germanium },
      surface: { i: planet.surface.ironium, b: planet.surface.boranium, g: planet.surface.germanium },
      population: planet.population,
      defensesPct: Math.min(100, planet.defenses),
      habForMe: planetHabitability(raceHab(player), [planet.env.grav, planet.env.temp, planet.env.rad]),
    };
    if (planet.starbase) {
      const design = designs.find((item) => item.id === planet.starbase?.designId);
      row.starbase = { designName: design?.name ?? "Starbase", hullId: design?.hullId ?? "space-station" };
    }
    known[planet.id] = row;
  }
  const seen: PlayerIntel["players"] = {};
  for (const other of players) {
    const raceName = typeof other.race.name === "string" ? other.race.name : other.name;
    if (other.num === player.num) {
      const prt = typeof other.race.prt === "string" ? other.race.prt : undefined;
      seen[String(other.num)] = prt ? { name: other.name, raceName, prt, seenYear: year } : { name: other.name, raceName, seenYear: year };
    } else {
      seen[String(other.num)] = { name: other.name, raceName, seenYear: year };
    }
  }
  return { planets: known, fleets: [], designs: {}, players: seen, minefields: {}, wormholes: {}, packets: [], salvage: [], hazards: {} };
}

function raceHab(player: PlayerState): HabitabilityInput {
  const spec = player.raceSpec;
  return {
    lo: triple(spec.habLo),
    hi: triple(spec.habHi),
    imm: flags(spec.immune),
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

function relationMap(diplomacy: InitialDiplomacy): Map<number, Record<string, Relation>> {
  const map = new Map<number, Record<string, Relation>>();
  for (const relation of diplomacy.relations) {
    const row = map.get(relation.from) ?? {};
    row[String(relation.to)] = relation.relation;
    map.set(relation.from, row);
  }
  return map;
}

function designContext(techLevels: Record<Field, number>, race: Race): DesignContext {
  return { techLevels, prt: race.prt, lrts: [...race.lrts], ownedMtParts: [], raceModifiers: { ...NEUTRAL_MODIFIERS } };
}

function defaultPlanId(plans: readonly BattlePlan[]): string {
  return plans.find((plan) => plan.isDefault)?.id ?? plans[0]?.id ?? "default";
}

function emptyIntel(): PlayerIntel {
  return { planets: {}, fleets: [], designs: {}, players: {}, minefields: {}, wormholes: {}, packets: [], salvage: [], hazards: {} };
}

function mineralsOf(amount: number): Minerals {
  return { ironium: amount, boranium: amount, germanium: amount };
}

function planetOrder(id: string): number {
  const match = /(\d+)/.exec(id);
  return match ? Number(match[1]) : 0;
}

function copyPlan(plan: BattlePlan): BattlePlan {
  return JSON.parse(JSON.stringify(plan)) as BattlePlan;
}
