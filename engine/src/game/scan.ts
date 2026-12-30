import type {
  DesignContext,
  DesignSpec,
  FleetIntel,
  FleetState,
  GameState,
  PlanetIntel,
  PlanetState,
  PlayerState,
  ShipDesign,
} from "@jason-stars/contracts";
import { boardDistance } from "../board.js";
import { hash32 } from "../battle/seed.js";
import { NEUTRAL_MODIFIERS } from "../design/availability.js";
import { isAvailable } from "../design/availability.js";
import { computeDesignSpec, readFits, reduceCloaking } from "../design/spec.js";
import { detectHazards as detectHazardIntel, hazardsAt } from "../events/hazards.js";
import {
  hazardDetectedMessage,
  hazardEnteredMessage,
  hazardGoneMessage,
  wormholeDetectedMessage,
} from "../events/messages.js";
import { planetHabitability, type HabitabilityInput } from "../race/hab.js";
import { createRng } from "../rng.js";
import type { RulesBundle } from "./rules.js";
import {
  builtInShipCloak,
  cargoReducesCloak,
  joatBuiltInPen,
  joatGateScan,
  lrtsOf,
  noPenetratingSensors,
  packetPenScan,
  prtOf,
  seesThroughCargo,
  starbaseBuiltInCloak,
} from "./race-rules.js";
import { mineRadius } from "./space.js";
import { ionicCloakScan } from "./steps/ionicCloakScan.js";

export type ScanEmit = (type: string, audience: number[], payload: Record<string, unknown>) => void;

export type ScanSource = {
  name: string;
  x: number;
  y: number;
  range: number;
  penRange: number;
  tachyon: number;
  orbitPlanetId: string | null;
  orbitScan: boolean;
};

const JOAT_HULLS = new Set(["scout", "destroyer", "frigate"]);

/** Build intel for every active seat. Create-game calls this with no emitter. */
export function scanState(state: GameState, rules: RulesBundle, emit?: ScanEmit): void {
  const specs = designSpecs(state, rules);
  for (const player of [...state.players].sort((left, right) => left.num - right.num)) {
    if (player.status !== "active") continue;
    scanPlayer(state, rules, specs, player, emit);
  }
}

export function scanSources(state: GameState, rules: RulesBundle, specs: Map<string, DesignSpec>, owner: number): ScanSource[] {
  const player = state.players.find((item) => item.num === owner);
  if (!player) return [];
  const sources: ScanSource[] = [];
  const planetScan = bestPlanetScanner(player, rules);
  for (const planet of [...state.planets].sort((left, right) => left.id.localeCompare(right.id))) {
    if (planet.owner !== owner) continue;
    if (planet.scanner) {
      sources.push({
        name: planet.name,
        x: planet.x,
        y: planet.y,
        range: planetScan.range,
        penRange: planetScan.penRange,
        tachyon: 0,
        orbitPlanetId: planet.id,
        orbitScan: false,
      });
    }
    if (planet.starbase) {
      const spec = specs.get(planet.starbase.designId);
      if (spec && (spec.scanRange > 0 || spec.penScanRange > 0)) {
        sources.push({
          name: planet.name,
          x: planet.x,
          y: planet.y,
          range: scaledRange(player, rules, spec.scanRange),
          penRange: scaledPen(player, spec.penScanRange),
          tachyon: tachyonCount(state, rules, planet.starbase.designId),
          orbitPlanetId: planet.id,
          orbitScan: false,
        });
      }
    }
  }
  for (const fleet of [...state.fleets].sort((left, right) => left.id.localeCompare(right.id))) {
    if (fleet.owner !== owner) continue;
    let range = 0;
    let penRange = 0;
    let tachyon = 0;
    let scanner = false;
    for (const token of fleet.tokens) {
      const spec = specs.get(token.designId);
      const design = state.designs.find((item) => item.id === token.designId);
      range = Math.max(range, spec?.scanRange ?? 0);
      penRange = Math.max(penRange, spec?.penScanRange ?? 0, joatPen(player, rules, design));
      tachyon += tachyonCount(state, rules, token.designId) * token.quantity;
      if (designHasScanner(state, rules, design)) scanner = true;
    }
    range = scaledRange(player, rules, range);
    penRange = scaledPen(player, penRange);
    if (range <= 0 && penRange <= 0 && !scanner) continue;
    sources.push({
      name: fleet.name,
      x: fleet.x,
      y: fleet.y,
      range,
      penRange,
      tachyon,
      orbitPlanetId: fleet.orbiting,
      orbitScan: scanner || range > 0 || penRange > 0,
    });
  }
  if (packetPenScan(player)) {
    for (const packet of state.packets) {
      if (packet.owner !== owner) continue;
      const pen = rules.gameConfig.scan.packetPenRange > 0 ? rules.gameConfig.scan.packetPenRange : packet.warp;
      sources.push({
        name: packet.id,
        x: packet.x,
        y: packet.y,
        range: 0,
        penRange: pen,
        tachyon: 0,
        orbitPlanetId: null,
        orbitScan: false,
      });
    }
  }
  return sources;
}

export function scannersCover(state: GameState, rules: RulesBundle, specs: Map<string, DesignSpec>, owner: number, x: number, y: number): boolean {
  return scanSources(state, rules, specs, owner).some(
    (source) => boardDistance(source.x, source.y, x, y, state.size.x, state.size.y) <= source.range,
  );
}

export function designSpecs(state: GameState, rules: RulesBundle): Map<string, DesignSpec> {
  const specs = new Map<string, DesignSpec>();
  for (const design of [...state.designs].sort((left, right) => left.id.localeCompare(right.id))) {
    const player = state.players.find((item) => String(item.num) === design.empireId);
    if (!player) continue;
    const context: DesignContext = {
      techLevels: { ...player.research.level },
      prt: prtOf(player),
      lrts: lrtsOf(player),
      ownedMtParts: [...player.mtPartsOwned],
      raceModifiers: { ...NEUTRAL_MODIFIERS },
    };
    specs.set(design.id, computeDesignSpec(design, rules.registry, context, rules.designConfig));
  }
  return specs;
}

function scanPlayer(
  state: GameState,
  rules: RulesBundle,
  specs: Map<string, DesignSpec>,
  player: PlayerState,
  emit?: ScanEmit,
): void {
  const intel = player.intel;
  if (!intel.hazards) intel.hazards = {};
  const sources = scanSources(state, rules, specs, player.num);
  const year = state.year;
  const edgeX = state.size.x;
  const edgeY = state.size.y;

  intel.fleets = [];
  intel.packets = [];
  intel.salvage = [];

  for (const planet of [...state.planets].sort((left, right) => left.id.localeCompare(right.id))) {
    if (planet.owner === player.num) {
      intel.planets[planet.id] = ownedReport(player, planet, state.designs, year);
      continue;
    }
    const orbit = sources.some((source) => source.orbitPlanetId === planet.id && source.orbitScan);
    const pen = sources.some((source) => boardDistance(source.x, source.y, planet.x, planet.y, edgeX, edgeY) <= source.penRange);
    const normal = sources.some((source) => boardDistance(source.x, source.y, planet.x, planet.y, edgeX, edgeY) <= source.range);
    const battle = state.battles.some(
      (row) => row.year === year && row.locationId === planet.id && row.audiences.includes(player.num),
    );
    const gate = joatGateScan(player) && joatSeesGate(state, rules, specs, player.num, planet);
    if (orbit || pen || battle || gate) {
      intel.planets[planet.id] = foreignReport(state, rules, player, planet, year);
      revealPlayer(intel, state, planet.owner, year);
    } else if (normal && !intel.planets[planet.id]) {
      intel.planets[planet.id] = contactReport(planet, year);
    }
  }

  for (const fleet of [...state.fleets].sort((left, right) => left.id.localeCompare(right.id))) {
    if (fleet.owner === player.num) continue;
    const seen = sources.some((source) => fleetDetected(state, rules, specs, fleet, source));
    if (!seen) continue;
    intel.fleets.push(fleetReport(fleet, specs));
    revealPlayer(intel, state, fleet.owner, year);
    const pen = sources.some(
      (source) => boardDistance(source.x, source.y, fleet.x, fleet.y, edgeX, edgeY) <= source.penRange,
    );
    for (const token of fleet.tokens) rememberDesign(intel, state, token.designId, pen);
  }

  for (const battle of state.battles) {
    if (battle.year !== year || !battle.audiences.includes(player.num)) continue;
    for (const token of battle.record.tokens) {
      if (token.designId) rememberDesign(intel, state, token.designId, true);
    }
  }

  for (const field of [...state.minefields].sort((left, right) => left.id.localeCompare(right.id))) {
    const radius = mineRadius(field.mines);
    const own = field.owner === player.num;
    const seen = own || sources.some(
      (source) => boardDistance(source.x, source.y, field.x, field.y, edgeX, edgeY) <= source.range + radius,
    );
    if (!seen) continue;
    intel.minefields[field.id] = {
      owner: field.owner,
      x: field.x,
      y: field.y,
      radius,
      kind: field.kind,
      seenYear: year,
    };
  }

  for (const pair of [...state.wormholes].sort((left, right) => left.id.localeCompare(right.id))) {
    const previous = intel.wormholes[pair.id];
    let next = previous ? { ...previous } : { seenYear: year };
    let saw = false;
    for (const end of ["a", "b"] as const) {
      const mouth = pair[end];
      const seen = sources.some((source) => boardDistance(source.x, source.y, mouth.x, mouth.y, edgeX, edgeY) <= source.range);
      if (!seen) continue;
      saw = true;
      next = { ...next, [end]: { x: mouth.x, y: mouth.y }, stability: pair.stability, seenYear: year };
      if (!previous?.[end] && emit) {
        const message = wormholeDetectedMessage({ source: sources[0]?.name ?? player.name, x: mouth.x, y: mouth.y });
        emit(message.type, [player.num], { wormholeId: pair.id, text: message.text });
      }
    }
    if (saw) intel.wormholes[pair.id] = next;
  }

  for (const packet of [...state.packets].sort((left, right) => left.id.localeCompare(right.id))) {
    const own = packet.owner === player.num;
    const seen = own || sources.some(
      (source) => boardDistance(source.x, source.y, packet.x, packet.y, edgeX, edgeY) <= source.range,
    );
    if (!seen) continue;
    intel.packets.push({
      id: packet.id,
      owner: packet.owner,
      x: packet.x,
      y: packet.y,
      destPlanetId: packet.destPlanetId,
      warp: packet.warp,
      driverWarp: packet.driverWarp,
      cargo: own || seesThroughCargo(player)
        ? { i: packet.cargo.i, b: packet.cargo.b, g: packet.cargo.g }
        : { i: 0, b: 0, g: 0 },
      launchedYear: packet.launchedYear,
    });
  }

  for (const pile of [...state.salvage].sort((left, right) => left.id.localeCompare(right.id))) {
    const own = pile.owner === player.num;
    const seen = own || sources.some(
      (source) => boardDistance(source.x, source.y, pile.x, pile.y, edgeX, edgeY) <= source.range,
    );
    if (!seen) continue;
    intel.salvage.push({
      id: pile.id,
      owner: pile.owner,
      x: pile.x,
      y: pile.y,
      cargo: { i: pile.cargo.i, b: pile.cargo.b, g: pile.cargo.g },
      createdYear: pile.createdYear,
    });
  }

  const fleets = [...state.fleets]
    .filter((fleet) => fleet.owner === player.num)
    .sort((left, right) => left.id.localeCompare(right.id))
    .map((fleet) => ({ id: fleet.id, x: fleet.x, y: fleet.y, wasInside: [] as string[] }));
  const hazardResult = detectHazardIntel({
    year,
    edge: edgeX,
    hazards: state.hazards,
    sources: sources.map((source) => ({ name: source.name, x: source.x, y: source.y, range: source.range })),
    fleetPositions: fleets,
    intel: intel.hazards,
  });
  intel.hazards = hazardResult.intel;
  if (emit) {
    for (const id of hazardResult.detected) {
      const hazard = state.hazards.find((item) => item.id === id);
      if (!hazard) continue;
      const message = hazardDetectedMessage({
        source: sources[0]?.name ?? player.name,
        kindLabel: hazard.kind,
        radius: hazard.radius,
        x: hazard.x,
        y: hazard.y,
      });
      emit(message.type, [player.num], { hazardId: hazard.id, text: message.text });
    }
    for (const id of hazardResult.gone) {
      const message = hazardGoneMessage({ kindLabel: "hazard", x: 0, y: 0 });
      emit(message.type, [player.num], { hazardId: id, text: message.text });
    }
    for (const entered of hazardResult.entered) {
      const hazard = state.hazards.find((item) => item.id === entered.hazardId);
      const fleet = state.fleets.find((item) => item.id === entered.fleetId);
      if (!hazard || !fleet) continue;
      const message = hazardEnteredMessage({ fleet: fleet.name, kindLabel: hazard.kind, effectLine: effectLine(hazard.kind) });
      emit(message.type, [player.num], { fleetId: fleet.id, hazardId: hazard.id, text: message.text });
    }
  }
}

function fleetDetected(
  state: GameState,
  rules: RulesBundle,
  specs: Map<string, DesignSpec>,
  fleet: FleetState,
  source: ScanSource,
): boolean {
  const owner = state.players.find((player) => player.num === fleet.owner);
  if (!owner) return false;
  const inIonic = hazardsAt(state.hazards, fleet, state.size.x, state.year).some((hazard) => hazard.kind === "ionicNebula");
  let cloak = fleetCloak(state, rules, specs, fleet, owner);
  cloak = ionicCloakScan(cloak, inIonic);
  cloak = reduceCloaking(cloak, source.tachyon, rules.designConfig);
  const reach = source.range * (1 - cloak / 100);
  return boardDistance(source.x, source.y, fleet.x, fleet.y, state.size.x, state.size.y) <= reach;
}

function fleetCloak(
  state: GameState,
  rules: RulesBundle,
  specs: Map<string, DesignSpec>,
  fleet: FleetState,
  owner: PlayerState,
): number {
  const cap = rules.gameConfig.scan.cloakCap;
  const builtIn = builtInShipCloak(owner, rules.gameConfig.scan.wmCloakPercent);
  const loaded = fleet.cargo.ironium + fleet.cargo.boranium + fleet.cargo.germanium + fleet.cargo.colonists > 0;
  let cloak = 100;
  let any = false;
  for (const token of fleet.tokens) {
    const spec = specs.get(token.designId);
    const design = state.designs.find((item) => item.id === token.designId);
    let value = spec ? (loaded && cargoReducesCloak(owner) ? spec.cloakFullPercent : spec.cloakPercent) : 0;
    if (design?.kind === "starbase" && starbaseBuiltInCloak(owner)) {
      value = Math.max(value, rules.gameConfig.scan.starbaseCloakPercent);
    }
    value = Math.max(value, builtIn);
    cloak = Math.min(cloak, value);
    any = true;
  }
  if (!any) return 0;
  return Math.min(cap, Math.max(0, cloak));
}

function fleetReport(fleet: FleetState, specs: Map<string, DesignSpec>): FleetIntel {
  let massKt = 0;
  for (const token of fleet.tokens) massKt += (specs.get(token.designId)?.mass ?? 0) * token.quantity;
  return {
    id: fleet.id,
    owner: fleet.owner,
    x: fleet.x,
    y: fleet.y,
    heading: fleet.heading ? { dx: fleet.heading.dx, dy: fleet.heading.dy, warp: fleet.heading.warp } : null,
    designs: fleet.tokens.map((token) => ({ designId: token.designId, count: token.quantity })),
    massKt,
  };
}

function contactReport(planet: PlanetState, year: number): PlanetIntel {
  return {
    planetId: planet.id,
    reportYear: year,
    owner: null,
    ownerKnown: false,
  };
}

function ownedReport(player: PlayerState, planet: PlanetState, designs: readonly ShipDesign[], year: number): PlanetIntel {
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
  return row;
}

function foreignReport(
  state: GameState,
  rules: RulesBundle,
  player: PlayerState,
  planet: PlanetState,
  year: number,
): PlanetIntel {
  const error = rules.gameConfig.scan.populationError;
  const rng = createRng(hash32(`${state.gameSeed}:${year}:scan-pop:${player.num}:${planet.id}`));
  const factor = 1 + (rng() * 2 - 1) * error;
  const row: PlanetIntel = {
    planetId: planet.id,
    reportYear: year,
    owner: planet.owner,
    ownerKnown: true,
    env: { grav: planet.env.grav, temp: planet.env.temp, rad: planet.env.rad },
    conc: { i: planet.conc.ironium, b: planet.conc.boranium, g: planet.conc.germanium },
    surface: { i: planet.surface.ironium, b: planet.surface.boranium, g: planet.surface.germanium },
    population: Math.max(0, Math.round(planet.population * factor)),
    defensesPct: Math.min(100, planet.defenses),
    habForMe: planetHabitability(raceHab(player), [planet.env.grav, planet.env.temp, planet.env.rad]),
  };
  if (planet.starbase) {
    const design = state.designs.find((item) => item.id === planet.starbase?.designId);
    row.starbase = { designName: design?.name ?? "Starbase", hullId: design?.hullId ?? "space-station" };
  }
  return row;
}

function rememberDesign(intel: PlayerState["intel"], state: GameState, designId: string, full: boolean): void {
  const design = state.designs.find((item) => item.id === designId);
  if (!design) return;
  const previous = intel.designs[designId];
  const slots = full || previous?.slots
    ? design.slots.map((slot) => ({ slotIndex: slot.slotIndex, partId: slot.partId, quantity: slot.quantity }))
    : null;
  intel.designs[designId] = {
    id: design.id,
    owner: Number(design.empireId),
    name: design.name,
    hullId: design.hullId,
    slots,
  };
}

function revealPlayer(intel: PlayerState["intel"], state: GameState, owner: number | null, year: number): void {
  if (owner === null) return;
  const other = state.players.find((player) => player.num === owner);
  if (!other) return;
  const raceName = typeof other.race.name === "string" ? other.race.name : other.name;
  const prt = prtOf(other) || undefined;
  intel.players[String(owner)] = prt
    ? { name: other.name, raceName, prt, seenYear: year }
    : { name: other.name, raceName, seenYear: year };
}

function bestPlanetScanner(player: PlayerState, rules: RulesBundle): { range: number; penRange: number } {
  const context: DesignContext = {
    techLevels: { ...player.research.level },
    prt: prtOf(player),
    lrts: lrtsOf(player),
    ownedMtParts: [...player.mtPartsOwned],
    raceModifiers: { ...NEUTRAL_MODIFIERS },
  };
  let range = 0;
  let penRange = 0;
  for (const part of rules.registry.byCategory.get("PlanetaryScanner") ?? []) {
    if (!isAvailable(part, context, rules.registry).available) continue;
    const scan = typeof part.stats.scanRange === "number" ? part.stats.scanRange : 0;
    const pen = typeof part.stats.scanRangePen === "number" ? part.stats.scanRangePen : 0;
    if (scan > range) {
      range = scan;
      penRange = pen;
    }
  }
  return { range: scaledRange(player, rules, range), penRange: scaledPen(player, penRange) };
}

function scaledRange(player: PlayerState, rules: RulesBundle, range: number): number {
  return noPenetratingSensors(player) ? range * rules.gameConfig.scan.nasRangeFactor : range;
}

function scaledPen(player: PlayerState, pen: number): number {
  return noPenetratingSensors(player) ? 0 : pen;
}

function designHasScanner(state: GameState, rules: RulesBundle, design: ShipDesign | undefined): boolean {
  if (!design) return false;
  const hull = rules.registry.hulls.get(design.hullId) ?? rules.registry.parts.get(design.hullId);
  if (!hull) return false;
  return readFits(design, hull, rules.registry).some((fit) => fit.slotType === "Scanner" || fit.part.category === "Scanner");
}

function joatPen(player: PlayerState, rules: RulesBundle, design: ShipDesign | undefined): number {
  if (!design || !joatBuiltInPen(player) || !JOAT_HULLS.has(design.hullId)) return 0;
  return (player.research.level.electronics ?? 0) * rules.gameConfig.scan.joatPenPerElectronics;
}

function tachyonCount(state: GameState, rules: RulesBundle, designId: string): number {
  const design = state.designs.find((item) => item.id === designId);
  if (!design) return 0;
  const hull = rules.registry.hulls.get(design.hullId);
  if (!hull) return 0;
  return readFits(design, hull, rules.registry).reduce(
    (sum, fit) => sum + (fit.part.stats.reduceCloaking === true ? fit.quantity : 0),
    0,
  );
}

function joatSeesGate(
  state: GameState,
  rules: RulesBundle,
  specs: Map<string, DesignSpec>,
  owner: number,
  planet: PlanetState,
): boolean {
  if (!planet.starbase) return false;
  const target = specs.get(planet.starbase.designId);
  if (!target || target.utility.stargateSafeRange === null) return false;
  for (const home of state.planets) {
    if (home.owner !== owner || !home.starbase) continue;
    const gate = specs.get(home.starbase.designId);
    if (!gate || gate.utility.stargateSafeRange === null) continue;
    const scanner = state.players.find((item) => item.num === owner);
    const planetRange = scanner ? bestPlanetScanner(scanner, rules).range : 0;
    const range = Math.max(gate.utility.stargateSafeRange, planetRange);
    if (boardDistance(home.x, home.y, planet.x, planet.y, state.size.x, state.size.y) <= range) return true;
  }
  return false;
}

function raceHab(player: PlayerState): HabitabilityInput {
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

function effectLine(kind: string): string {
  if (kind === "ionicNebula") return "Shields are halved here.";
  if (kind === "methaneCloud") return "Torpedoes do not work here.";
  return "Asteroids can damage ships above warp 4.";
}
