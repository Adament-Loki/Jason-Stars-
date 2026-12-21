import type { SizeName } from "../index.js";
import { parseRandomEventSettings } from "../events.js";
import { PERSONA_PRESETS, RESEARCH_FIELDS, type AiPersona } from "./ai.js";
import {
  DENSITIES,
  PLAYER_POSITIONS,
  type FieldProblem,
  type GameConfig,
  type GameEconomy,
  type GameSettings,
  type MineralCost,
  type Range,
} from "./settings.js";
import { ALLIANCE_LABELS, TEAM_LABELS, type Seat } from "./seat.js";
import type { VictoryConditions } from "./victory.js";

export function parseGameConfig(input: unknown): { ok: true; value: GameConfig } | { ok: false; problems: FieldProblem[] } {
  const problems: FieldProblem[] = [];
  if (!isRecord(input)) return { ok: false, problems: [{ path: "gameConfig", message: "Game config must be an object." }] };
  if (input.schema !== "gameConfig" || input.schemaVersion !== 1) {
    problems.push({ path: "schema", message: "Game config schema must be gameConfig version 1." });
  }
  const nameMax = positiveInt(input.nameMax, "nameMax", problems);
  const homeworldCaps = sizeMap(input.homeworldCaps, "homeworldCaps", problems);
  const densityFactors = namedNumbers(input.densityFactors, DENSITIES, "densityFactors", problems);
  const positionFactors = namedNumbers(input.positionFactors, PLAYER_POSITIONS, "positionFactors", problems);
  const start = parseStart(input.start, problems);
  const economy = parseEconomy(input.economy, problems);
  if (!isRecord(input.space)) problems.push({ path: "space", message: "Space constants must be an object." });
  if (!isRecord(input.scan)) problems.push({ path: "scan", message: "Scan constants must be an object." });
  if (problems.length > 0 || nameMax === undefined || !homeworldCaps || !densityFactors || !positionFactors || !start || !economy) {
    return { ok: false, problems };
  }
  return {
    ok: true,
    value: { ...(input as GameConfig), start, economy },
  };
}

export function validateGameSettings(input: unknown, config: GameConfig): FieldProblem[] {
  const problems: FieldProblem[] = [];
  if (!isRecord(input)) return [{ path: "settings", message: "Game settings must be an object." }];
  if (input.schema !== "gameSettings" || input.schemaVersion !== 1) {
    problems.push({ path: "schema", message: "Settings schema must be gameSettings version 1." });
  }
  if (typeof input.name !== "string" || input.name.trim().length < 1 || input.name.length > config.nameMax) {
    problems.push({ path: "name", message: `Name must be 1 to ${config.nameMax} characters.` });
  }
  if (typeof input.size !== "string" || !isSize(input.size)) {
    problems.push({ path: "size", message: "Size must be small, medium, large, or huge." });
  }
  if (!includes(DENSITIES, input.density)) problems.push({ path: "density", message: "Density must be sparse, normal, dense, or packed." });
  if (!includes(PLAYER_POSITIONS, input.playerPositions)) {
    problems.push({ path: "playerPositions", message: "Player positions must be close, moderate, farther, or distant." });
  }
  if (!isSeedValue(input.seed)) problems.push({ path: "seed", message: "Seed must be a whole number from 0 to 4294967295." });
  const cap = typeof input.size === "string" && isSize(input.size) ? config.homeworldCaps[input.size] : 1;
  if (!Number.isInteger(input.maxPlayers) || (input.maxPlayers as number) < 1 || (input.maxPlayers as number) > cap) {
    problems.push({ path: "maxPlayers", message: `Player count must be 1 to ${cap} for this size.` });
  }
  const events = parseRandomEventSettings(input.randomEvents);
  if (!events.ok) problems.push({ path: "randomEvents", message: "Random event rates are invalid." });
  for (const key of ["publicPlayerScores", "computerAlliances", "slowTech", "maxMinerals"] as const) {
    if (typeof input[key] !== "boolean") problems.push({ path: key, message: `${key} must be true or false.` });
  }
  if (input.startMode !== "normal" && input.startMode !== "accelerated") {
    problems.push({ path: "startMode", message: "Start mode must be normal or accelerated." });
  }
  if (input.mode !== "local") problems.push({ path: "mode", message: "This version only stores local games." });
  if (input.teamsWinTogether !== true) problems.push({ path: "teamsWinTogether", message: "Teammates always win together." });
  problems.push(...validateVictory(input.victory, config));
  return problems;
}

export function validateSeats(settings: GameSettings, seats: unknown): FieldProblem[] {
  const problems: FieldProblem[] = [];
  if (!Array.isArray(seats)) return [{ path: "seats", message: "Seats must be a list." }];
  if (seats.length !== settings.maxPlayers) {
    problems.push({ path: "seats", message: `Expected ${settings.maxPlayers} seats.` });
  }
  const parsed: Seat[] = [];
  seats.forEach((seat, index) => {
    const path = `seats.${index}`;
    if (!isRecord(seat)) {
      problems.push({ path, message: "Each seat must be an object." });
      return;
    }
    if (seat.num !== index + 1) problems.push({ path: `${path}.num`, message: "Seat numbers must run from 1 in order." });
    if (seat.kind !== "human" && seat.kind !== "ai") problems.push({ path: `${path}.kind`, message: "Seat kind must be human or ai." });
    if (seat.kind === "human" && seat.ai !== null) problems.push({ path: `${path}.ai`, message: "A human seat has no AI persona." });
    if (seat.kind === "ai") problems.push(...validatePersona(seat.ai, `${path}.ai`));
    if (seat.team !== null && !includes(TEAM_LABELS, seat.team)) {
      problems.push({ path: `${path}.team`, message: "Team must be A through H, or none." });
    }
    if (seat.alliance !== null && !includes(ALLIANCE_LABELS, seat.alliance)) {
      problems.push({ path: `${path}.alliance`, message: "Alliance must be 1 through 8, or none." });
    }
    if (typeof seat.color !== "string" || seat.color.length === 0) {
      problems.push({ path: `${path}.color`, message: "Each seat needs a color." });
    }
    if (!seatHasRace(seat)) {
      problems.push({ path: `${path}.race`, message: "Each seat needs a race." });
    }
    parsed.push(seat as Seat);
  });
  const humans = parsed.filter((seat) => seat.kind === "human").length;
  if (humans !== 1) problems.push({ path: "seats.humanCount", message: "A local game needs exactly one human seat." });
  problems.push(...teamAllianceProblems(parsed));
  return problems;
}

export function seatWarnings(seats: readonly Seat[]): FieldProblem[] {
  const warnings: FieldProblem[] = [];
  for (const label of TEAM_LABELS) {
    if (seats.filter((seat) => seat.team === label).length === 1) {
      warnings.push({ path: "seats.team", message: `Team ${label} has one member and has no effect.` });
    }
  }
  for (const label of ALLIANCE_LABELS) {
    if (seats.filter((seat) => seat.alliance === label).length === 1) {
      warnings.push({ path: "seats.alliance", message: `Alliance ${label} has one member and has no effect.` });
    }
  }
  return warnings;
}

/** Later seats that reuse a race name get " (2)", " (3)", and so on. */
export function withUniqueRaceNames<T extends { raceMeta: { name: string }; raceSnapshot: Record<string, unknown> }>(seats: readonly T[]): T[] {
  const seen = new Map<string, number>();
  return seats.map((seat) => {
    const base = seat.raceMeta.name;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    if (count === 1) return seat;
    const name = `${base} (${count})`;
    return {
      ...seat,
      raceMeta: { ...seat.raceMeta, name },
      raceSnapshot: { ...seat.raceSnapshot, name },
    };
  });
}

function seatHasRace(seat: Record<string, unknown>): boolean {
  if (!isRecord(seat.raceMeta) || typeof seat.raceMeta.name !== "string" || seat.raceMeta.name.trim() === "") return false;
  return isRecord(seat.raceSnapshot) && Object.keys(seat.raceSnapshot).length > 0;
}

function teamAllianceProblems(seats: readonly Seat[]): FieldProblem[] {
  const problems: FieldProblem[] = [];
  for (const team of TEAM_LABELS) {
    const alliances = new Set(
      seats.filter((seat) => seat.team === team && seat.alliance !== null).map((seat) => seat.alliance),
    );
    if (alliances.size > 1) {
      problems.push({ path: "seats.alliance", message: `Team ${team} cannot name two different alliance groups.` });
    }
  }
  return problems;
}

function validateVictory(input: unknown, config: GameConfig): FieldProblem[] {
  if (!isRecord(input) || !isRecord(input.enabled)) {
    return [{ path: "victory", message: "Victory conditions must be an object." }];
  }
  const problems: FieldProblem[] = [];
  const enabled = input.enabled;
  const ranges = config.victoryRanges;
  checkOptional(enabled.ownPlanetsPct, ranges.ownPlanetsPct, "victory.enabled.ownPlanetsPct", problems);
  if (enabled.attainTech !== undefined) {
    if (!isRecord(enabled.attainTech)) problems.push({ path: "victory.enabled.attainTech", message: "Tech victory needs a level and a field count." });
    else {
      checkOptional(enabled.attainTech.level, ranges.attainTechLevel, "victory.enabled.attainTech.level", problems);
      checkOptional(enabled.attainTech.fields, ranges.attainTechFields, "victory.enabled.attainTech.fields", problems);
    }
  }
  checkOptional(enabled.exceedScore, ranges.exceedScore, "victory.enabled.exceedScore", problems);
  checkOptional(enabled.exceedSecondPlacePct, ranges.exceedSecondPlacePct, "victory.enabled.exceedSecondPlacePct", problems);
  checkOptional(enabled.productionCapacityK, ranges.productionCapacityK, "victory.enabled.productionCapacityK", problems);
  checkOptional(enabled.capitalShips, ranges.capitalShips, "victory.enabled.capitalShips", problems);
  checkOptional(enabled.highestScoreAfterYears, ranges.highestScoreAfterYears, "victory.enabled.highestScoreAfterYears", problems);
  const count = Object.values(enabled).filter((value) => value !== undefined).length;
  if (count < 1) problems.push({ path: "victory.enabled", message: "Turn on at least one victory condition." });
  if (!inRange(input.criteriaRequired, ranges.criteriaRequired)) {
    problems.push({ path: "victory.criteriaRequired", message: `Criteria required must be ${ranges.criteriaRequired.min} to ${ranges.criteriaRequired.max}.` });
  } else if (typeof input.criteriaRequired === "number" && input.criteriaRequired > count) {
    problems.push({ path: "victory.criteriaRequired", message: "Criteria required cannot exceed the conditions that are on." });
  }
  if (!inRange(input.minYears, ranges.minYears)) {
    problems.push({ path: "victory.minYears", message: `Minimum years must be ${ranges.minYears.min} to ${ranges.minYears.max}.` });
  }
  if (input.lastPlayerStanding !== true) {
    problems.push({ path: "victory.lastPlayerStanding", message: "Last team standing is always on." });
  }
  return problems;
}

function validatePersona(input: unknown, path: string): FieldProblem[] {
  if (!isRecord(input) || !isRecord(input.persona)) return [{ path, message: "An AI seat needs a persona." }];
  const persona = input.persona as Partial<AiPersona>;
  const problems: FieldProblem[] = [];
  const choices = [...PERSONA_PRESETS, "random", "custom"];
  if (!choices.includes(persona.choice as string)) problems.push({ path: `${path}.persona.choice`, message: "Persona choice is unknown." });
  if (!isRecord(persona.axes) || !axis(persona.axes.research) || !axis(persona.axes.expansion) || !axis(persona.axes.aggression)) {
    problems.push({ path: `${path}.persona.axes`, message: "Persona axes must be whole numbers from 0 to 100." });
  }
  if (persona.researchFieldWeights !== undefined) {
    if (!isRecord(persona.researchFieldWeights)) {
      problems.push({ path: `${path}.persona.researchFieldWeights`, message: "Research weights must be an object." });
    } else {
      for (const [field, weight] of Object.entries(persona.researchFieldWeights)) {
        if (!RESEARCH_FIELDS.includes(field as (typeof RESEARCH_FIELDS)[number]) || typeof weight !== "number" || weight < 0 || weight > 3) {
          problems.push({ path: `${path}.persona.researchFieldWeights.${field}`, message: "Research weights must be 0 to 3 on a known field." });
        }
      }
    }
  }
  return problems;
}

function checkOptional(value: unknown, range: Range, path: string, problems: FieldProblem[]): void {
  if (value === undefined) return;
  if (!inRange(value, range)) problems.push({ path, message: `Must be a whole number from ${range.min} to ${range.max}.` });
}

function inRange(value: unknown, range: Range): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= range.min && value <= range.max;
}

function axis(value: unknown): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 100;
}

function parseEconomy(value: unknown, problems: FieldProblem[]): GameEconomy | undefined {
  if (!isRecord(value)) {
    problems.push({ path: "economy", message: "Economy values must be an object." });
    return undefined;
  }
  const mineralDecayFactor = positiveInt(value.mineralDecayFactor, "economy.mineralDecayFactor", problems);
  const minMineralConcentration = positiveInt(value.minMineralConcentration, "economy.minMineralConcentration", problems);
  const homeworldConcFloor = nonNegativeInt(value.homeworldConcFloor, "economy.homeworldConcFloor", problems);
  const overcrowdResourcePenalty = nonNegativeNumber(value.overcrowdResourcePenalty, "economy.overcrowdResourcePenalty", problems);
  const overcrowdResourceMax = nonNegativeNumber(value.overcrowdResourceMax, "economy.overcrowdResourceMax", problems);
  const overcrowdDieoffRate = nonNegativeNumber(value.overcrowdDieoffRate, "economy.overcrowdDieoffRate", problems);
  const overcrowdDieoffRateMax = nonNegativeNumber(value.overcrowdDieoffRateMax, "economy.overcrowdDieoffRateMax", problems);
  const baseMaxPopulation = positiveInt(value.baseMaxPopulation, "economy.baseMaxPopulation", problems);
  const factoryGermanium = nonNegativeInt(value.factoryGermanium, "economy.factoryGermanium", problems);
  const factoryGermaniumGe = nonNegativeInt(value.factoryGermaniumGe, "economy.factoryGermaniumGe", problems);
  const defenseCost = parseCost(value.defenseCost, "economy.defenseCost", problems);
  const scannerCost = parseCost(value.scannerCost, "economy.scannerCost", problems);
  const alchemyResources = positiveInt(value.alchemyResources, "economy.alchemyResources", problems);
  const terraformResources = positiveInt(value.terraformResources, "economy.terraformResources", problems);
  const ilDefenseCostFactor = positiveNumber(value.ilDefenseCostFactor, "economy.ilDefenseCostFactor", problems);
  const ilWeaponsCostFactor = positiveNumber(value.ilWeaponsCostFactor, "economy.ilWeaponsCostFactor", problems);
  const ilStarbaseGrowthBonus = nonNegativeNumber(value.ilStarbaseGrowthBonus, "economy.ilStarbaseGrowthBonus", problems);
  const arHabFloor = nonNegativeInt(value.arHabFloor, "economy.arHabFloor", problems);
  const maxOps = positiveInt(value.maxOps, "economy.maxOps", problems);
  const messageMax = positiveInt(value.messageMax, "economy.messageMax", problems);
  const defensesPerHab = positiveInt(value.defensesPerHab, "economy.defensesPerHab", problems);
  const defensesMin = nonNegativeInt(value.defensesMin, "economy.defensesMin", problems);
  const defensesMax = positiveInt(value.defensesMax, "economy.defensesMax", problems);
  const autoDefenseColonists = positiveInt(value.autoDefenseColonists, "economy.autoDefenseColonists", problems);
  const scorePopPerPoint = positiveInt(value.scorePopPerPoint, "economy.scorePopPerPoint", problems);
  const scorePopCap = positiveInt(value.scorePopCap, "economy.scorePopCap", problems);
  const scoreStarbase = nonNegativeInt(value.scoreStarbase, "economy.scoreStarbase", problems);
  const scoreResourcesPerPoint = positiveInt(value.scoreResourcesPerPoint, "economy.scoreResourcesPerPoint", problems);
  const scoreEscortPower = nonNegativeInt(value.scoreEscortPower, "economy.scoreEscortPower", problems);
  const scoreCapitalPower = positiveInt(value.scoreCapitalPower, "economy.scoreCapitalPower", problems);
  const scoreTechScaleNum = positiveInt(value.scoreTechScaleNum, "economy.scoreTechScaleNum", problems);
  const scoreTechScaleDen = positiveInt(value.scoreTechScaleDen, "economy.scoreTechScaleDen", problems);
  const basicDefenseCoverage = positiveNumber(value.basicDefenseCoverage, "economy.basicDefenseCoverage", problems);
  const smartDefenseCoverageFactor = nonNegativeNumber(value.smartDefenseCoverageFactor, "economy.smartDefenseCoverageFactor", problems);
  const invasionDefenseCoverageFactor = nonNegativeNumber(value.invasionDefenseCoverageFactor, "economy.invasionDefenseCoverageFactor", problems);
  const wmInvasionAttackBonus = positiveNumber(value.wmInvasionAttackBonus, "economy.wmInvasionAttackBonus", problems);
  const ilInvasionDefendBonus = positiveNumber(value.ilInvasionDefendBonus, "economy.ilInvasionDefendBonus", problems);
  const ilBombKillFactor = nonNegativeNumber(value.ilBombKillFactor, "economy.ilBombKillFactor", problems);
  const ilRepairFactor = optionalNumber(value.ilRepairFactor, 2, "economy.ilRepairFactor", problems);
  const ilTransportOutput = optionalNumber(value.ilTransportOutput, 0.3, "economy.ilTransportOutput", problems);
  const ilTransportCap = optionalNumber(value.ilTransportCap, 0.15, "economy.ilTransportCap", problems);
  const cheapEngineFailChance = optionalNumber(value.cheapEngineFailChance, 0.1, "economy.cheapEngineFailChance", problems);
  const cheapEngineFailWarp = optionalNumber(value.cheapEngineFailWarp, 6, "economy.cheapEngineFailWarp", problems);
  const bleedingEdgeCostFactor = optionalNumber(value.bleedingEdgeCostFactor, 2, "economy.bleedingEdgeCostFactor", problems);
  const bleedingEdgeMiniFactor = optionalNumber(value.bleedingEdgeMiniFactor, 0.5, "economy.bleedingEdgeMiniFactor", problems);
  if (
    mineralDecayFactor === undefined || minMineralConcentration === undefined || homeworldConcFloor === undefined
    || overcrowdResourcePenalty === undefined || overcrowdResourceMax === undefined || overcrowdDieoffRate === undefined
    || overcrowdDieoffRateMax === undefined || baseMaxPopulation === undefined || factoryGermanium === undefined
    || factoryGermaniumGe === undefined || !defenseCost || !scannerCost || alchemyResources === undefined
    || terraformResources === undefined || ilDefenseCostFactor === undefined || ilWeaponsCostFactor === undefined
    || ilStarbaseGrowthBonus === undefined || arHabFloor === undefined || maxOps === undefined || messageMax === undefined
    || defensesPerHab === undefined || defensesMin === undefined || defensesMax === undefined
    || autoDefenseColonists === undefined || scorePopPerPoint === undefined || scorePopCap === undefined
    || scoreStarbase === undefined || scoreResourcesPerPoint === undefined || scoreEscortPower === undefined
    || scoreCapitalPower === undefined     || scoreTechScaleNum === undefined || scoreTechScaleDen === undefined
    || basicDefenseCoverage === undefined || smartDefenseCoverageFactor === undefined
    || invasionDefenseCoverageFactor === undefined || wmInvasionAttackBonus === undefined
    || ilInvasionDefendBonus === undefined || ilBombKillFactor === undefined
    || ilRepairFactor === undefined || ilTransportOutput === undefined || ilTransportCap === undefined
    || cheapEngineFailChance === undefined || cheapEngineFailWarp === undefined || bleedingEdgeCostFactor === undefined
    || bleedingEdgeMiniFactor === undefined
  ) return undefined;
  return {
    mineralDecayFactor,
    minMineralConcentration,
    homeworldConcFloor,
    overcrowdResourcePenalty,
    overcrowdResourceMax,
    overcrowdDieoffRate,
    overcrowdDieoffRateMax,
    baseMaxPopulation,
    factoryGermanium,
    factoryGermaniumGe,
    defenseCost,
    scannerCost,
    alchemyResources,
    terraformResources,
    ilDefenseCostFactor,
    ilWeaponsCostFactor,
    ilStarbaseGrowthBonus,
    arHabFloor,
    maxOps,
    messageMax,
    defensesPerHab,
    defensesMin,
    defensesMax,
    autoDefenseColonists,
    scorePopPerPoint,
    scorePopCap,
    scoreStarbase,
    scoreResourcesPerPoint,
    scoreEscortPower,
    scoreCapitalPower,
    scoreTechScaleNum,
    scoreTechScaleDen,
    basicDefenseCoverage,
    smartDefenseCoverageFactor,
    invasionDefenseCoverageFactor,
    wmInvasionAttackBonus,
    ilInvasionDefendBonus,
    ilBombKillFactor,
    ilRepairFactor,
    ilTransportOutput,
    ilTransportCap,
    cheapEngineFailChance,
    cheapEngineFailWarp,
    bleedingEdgeCostFactor,
    bleedingEdgeMiniFactor,
  };
}

function optionalNumber(value: unknown, fallback: number, path: string, problems: FieldProblem[]): number | undefined {
  if (value === undefined) return fallback;
  return nonNegativeNumber(value, path, problems);
}

function parseCost(value: unknown, path: string, problems: FieldProblem[]): MineralCost | undefined {
  if (!isRecord(value)) {
    problems.push({ path, message: "Cost must be an object." });
    return undefined;
  }
  const ironium = nonNegativeInt(value.ironium, `${path}.ironium`, problems);
  const boranium = nonNegativeInt(value.boranium, `${path}.boranium`, problems);
  const germanium = nonNegativeInt(value.germanium, `${path}.germanium`, problems);
  const resources = nonNegativeInt(value.resources, `${path}.resources`, problems);
  if (ironium === undefined || boranium === undefined || germanium === undefined || resources === undefined) return undefined;
  return { ironium, boranium, germanium, resources };
}

function nonNegativeNumber(value: unknown, path: string, problems: FieldProblem[]): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    problems.push({ path, message: "Expected a non-negative number." });
    return undefined;
  }
  return value;
}

function parseStart(value: unknown, problems: FieldProblem[]): GameConfig["start"] | undefined {
  if (!isRecord(value)) {
    problems.push({ path: "start", message: "Start values must be an object." });
    return undefined;
  }
  const concFloor = nonNegativeInt(value.concFloor, "start.concFloor", problems);
  const maxMineralsConc = nonNegativeInt(value.maxMineralsConc, "start.maxMineralsConc", problems);
  const surfaceKt = nonNegativeInt(value.surfaceKt, "start.surfaceKt", problems);
  const normal = parseStock(value.normal, "start.normal", problems);
  const acceleratedStock = parseStock(value.accelerated, "start.accelerated", problems);
  const surfaceMultiplier = isRecord(value.accelerated) ? positiveNumber(value.accelerated.surfaceMultiplier, "start.accelerated.surfaceMultiplier", problems) : undefined;
  const secondStock = parseStock(value.second, "start.second", problems);
  const rangeLy = isRecord(value.second) ? nonNegativeInt(value.second.rangeLy, "start.second.rangeLy", problems) : undefined;
  const minHabPercent = isRecord(value.second) ? nonNegativeInt(value.second.minHabPercent, "start.second.minHabPercent", problems) : undefined;
  const ar = parseAr(value.ar, problems);
  const starbaseHullId = text(value.starbaseHullId, "start.starbaseHullId", problems);
  const joatOrbitalPartId = text(value.joatOrbitalPartId, "start.joatOrbitalPartId", problems);
  const wmOrbitalPartId = text(value.wmOrbitalPartId, "start.wmOrbitalPartId", problems);
  const heEnginePartId = text(value.heEnginePartId, "start.heEnginePartId", problems);
  const secondPlanetPrt = stringList(value.secondPlanetPrt, "start.secondPlanetPrt", problems);
  if (
    concFloor === undefined || maxMineralsConc === undefined || surfaceKt === undefined || !normal || !acceleratedStock
    || surfaceMultiplier === undefined || !secondStock || rangeLy === undefined || minHabPercent === undefined || !ar
    || !starbaseHullId || !joatOrbitalPartId || !wmOrbitalPartId || !heEnginePartId || !secondPlanetPrt
  ) return undefined;
  return {
    concFloor,
    maxMineralsConc,
    surfaceKt,
    normal,
    accelerated: { ...acceleratedStock, surfaceMultiplier },
    second: { ...secondStock, rangeLy, minHabPercent },
    ar,
    starbaseHullId,
    joatOrbitalPartId,
    wmOrbitalPartId,
    heEnginePartId,
    secondPlanetPrt,
  };
}

function parseStock(value: unknown, path: string, problems: FieldProblem[]): GameConfig["start"]["normal"] | undefined {
  if (!isRecord(value)) {
    problems.push({ path, message: "Starting stock must be an object." });
    return undefined;
  }
  const population = nonNegativeInt(value.population, `${path}.population`, problems);
  const factories = nonNegativeInt(value.factories, `${path}.factories`, problems);
  const mines = nonNegativeInt(value.mines, `${path}.mines`, problems);
  const defenses = nonNegativeInt(value.defenses, `${path}.defenses`, problems);
  const scanner = flag(value.scanner, `${path}.scanner`, problems);
  if (population === undefined || factories === undefined || mines === undefined || defenses === undefined || scanner === undefined) return undefined;
  return { population, factories, mines, defenses, scanner };
}

function parseAr(value: unknown, problems: FieldProblem[]): GameConfig["start"]["ar"] | undefined {
  if (!isRecord(value)) {
    problems.push({ path: "start.ar", message: "AR start values must be an object." });
    return undefined;
  }
  const factories = nonNegativeInt(value.factories, "start.ar.factories", problems);
  const mines = nonNegativeInt(value.mines, "start.ar.mines", problems);
  const defenses = nonNegativeInt(value.defenses, "start.ar.defenses", problems);
  const scanner = flag(value.scanner, "start.ar.scanner", problems);
  const starbaseHullId = text(value.starbaseHullId, "start.ar.starbaseHullId", problems);
  if (factories === undefined || mines === undefined || defenses === undefined || scanner === undefined || !starbaseHullId) return undefined;
  return { factories, mines, defenses, scanner, starbaseHullId };
}

function nonNegativeInt(value: unknown, path: string, problems: FieldProblem[]): number | undefined {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    problems.push({ path, message: "Expected a non-negative integer." });
    return undefined;
  }
  return value;
}

function positiveNumber(value: unknown, path: string, problems: FieldProblem[]): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    problems.push({ path, message: "Expected a positive number." });
    return undefined;
  }
  return value;
}

function flag(value: unknown, path: string, problems: FieldProblem[]): boolean | undefined {
  if (typeof value !== "boolean") {
    problems.push({ path, message: "Expected a boolean." });
    return undefined;
  }
  return value;
}

function text(value: unknown, path: string, problems: FieldProblem[]): string | undefined {
  if (typeof value !== "string" || value.length === 0) {
    problems.push({ path, message: "Expected text." });
    return undefined;
  }
  return value;
}

function stringList(value: unknown, path: string, problems: FieldProblem[]): string[] | undefined {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string" || item.length === 0)) {
    problems.push({ path, message: "Expected a list of names." });
    return undefined;
  }
  return [...value];
}

function positiveInt(value: unknown, path: string, problems: FieldProblem[]): number | undefined {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    problems.push({ path, message: `${path} must be a positive whole number.` });
    return undefined;
  }
  return value;
}

function sizeMap(value: unknown, path: string, problems: FieldProblem[]): Record<SizeName, number> | undefined {
  if (!isRecord(value)) {
    problems.push({ path, message: `${path} must be an object.` });
    return undefined;
  }
  return value as Record<SizeName, number>;
}

function namedNumbers<T extends string>(value: unknown, names: readonly T[], path: string, problems: FieldProblem[]): Record<T, number> | undefined {
  if (!isRecord(value)) {
    problems.push({ path, message: `${path} must be an object.` });
    return undefined;
  }
  for (const name of names) {
    if (typeof value[name] !== "number") problems.push({ path: `${path}.${name}`, message: `${path}.${name} must be a number.` });
  }
  return value as Record<T, number>;
}

function includes(list: readonly string[], value: unknown): boolean {
  return typeof value === "string" && list.includes(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSize(value: string): value is SizeName {
  return value === "small" || value === "medium" || value === "large" || value === "huge";
}

function isSeedValue(value: unknown): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 0xffffffff;
}

export type { GameSettings, VictoryConditions };
