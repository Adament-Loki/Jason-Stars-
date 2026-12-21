import { RANDOM_EVENT_KINDS, type RandomEventSettings } from "../events.js";
import type { SizeName } from "../index.js";
import type { VictoryConditions } from "./victory.js";

export const DENSITIES = ["sparse", "normal", "dense", "packed"] as const;
export type Density = (typeof DENSITIES)[number];

export const PLAYER_POSITIONS = ["close", "moderate", "farther", "distant"] as const;
export type PlayerPositions = (typeof PLAYER_POSITIONS)[number];

export type GameSettings = {
  schema: "gameSettings";
  schemaVersion: 1;
  name: string;
  size: SizeName;
  density: Density;
  playerPositions: PlayerPositions;
  seed: number;
  maxPlayers: number;
  randomEvents: RandomEventSettings;
  publicPlayerScores: boolean;
  computerAlliances: boolean;
  slowTech: boolean;
  startMode: "normal" | "accelerated";
  maxMinerals: boolean;
  victory: VictoryConditions;
  mode: "local";
  teamsWinTogether: true;
};

export type Range = { min: number; max: number };

export type StartStock = {
  population: number;
  factories: number;
  mines: number;
  defenses: number;
  scanner: boolean;
};

/** Starting empire numbers. Surface minerals and the concentration floor are shared. */
export type GameStart = {
  concFloor: number;
  maxMineralsConc: number;
  surfaceKt: number;
  normal: StartStock;
  accelerated: StartStock & { surfaceMultiplier: number };
  second: StartStock & { rangeLy: number; minHabPercent: number };
  ar: { factories: number; mines: number; defenses: number; scanner: boolean; starbaseHullId: string };
  starbaseHullId: string;
  joatOrbitalPartId: string;
  wmOrbitalPartId: string;
  heEnginePartId: string;
  secondPlanetPrt: string[];
};

export type MineralCost = { ironium: number; boranium: number; germanium: number; resources: number };

/** Turn-economy constants. Mining, production, growth, and score read these. */
export type GameEconomy = {
  mineralDecayFactor: number;
  minMineralConcentration: number;
  homeworldConcFloor: number;
  overcrowdResourcePenalty: number;
  overcrowdResourceMax: number;
  overcrowdDieoffRate: number;
  overcrowdDieoffRateMax: number;
  baseMaxPopulation: number;
  factoryGermanium: number;
  factoryGermaniumGe: number;
  defenseCost: MineralCost;
  scannerCost: MineralCost;
  alchemyResources: number;
  terraformResources: number;
  ilDefenseCostFactor: number;
  ilWeaponsCostFactor: number;
  ilStarbaseGrowthBonus: number;
  arHabFloor: number;
  maxOps: number;
  messageMax: number;
  defensesPerHab: number;
  defensesMin: number;
  defensesMax: number;
  autoDefenseColonists: number;
  scorePopPerPoint: number;
  scorePopCap: number;
  scoreStarbase: number;
  scoreResourcesPerPoint: number;
  scoreEscortPower: number;
  scoreCapitalPower: number;
  scoreTechScaleNum: number;
  scoreTechScaleDen: number;
  basicDefenseCoverage: number;
  smartDefenseCoverageFactor: number;
  invasionDefenseCoverageFactor: number;
  wmInvasionAttackBonus: number;
  ilInvasionDefendBonus: number;
  ilBombKillFactor: number;
  ilRepairFactor: number;
  ilTransportOutput: number;
  ilTransportCap: number;
  cheapEngineFailChance: number;
  cheapEngineFailWarp: number;
  bleedingEdgeCostFactor: number;
  bleedingEdgeMiniFactor: number;
};

/** Space, packet, stargate, salvage, terraform, and Mystery Trader constants. */
export type GameSpace = {
  minefield: {
    standard: MinefieldProfile;
    heavy: MinefieldProfile;
    speedTrap: MinefieldProfile;
    baseDecay: number;
    planetDecay: number;
    sdPlanetDecay: number;
    detonateDecay: number;
    sdDecayFactor: number;
    maxDecay: number;
    amLayFactor: number;
    moveLayFactor: number;
  };
  packet: {
    decayRate: { 1: number; 2: number; 3: number };
    maxOverwarp: number;
    minDecay: number;
    damageDivisor: number;
  };
  stargate: { maxRangeFactor: number; maxHullMassFactor: number };
  salvage: { decayRate: number; decayMin: number };
  wormhole: {
    jiggleDistance: number;
    jumpChance: Record<string, number>;
    yearsToDegrade: Record<string, number>;
  };
  terraform: { click: number; atCostFactor: number; ilCostFactor: number; atRangeBonus: number };
  alchemyMineralsEach: number;
  ilEnvChance: number;
  mysteryTrader: {
    minWarp: number;
    maxWarp: number;
    requestedBoonKt: number;
    chanceCourseChange: number;
    chanceSpeedUpOnly: number;
    chanceAgain: number;
    chanceMaxTechGetsPart: number;
    techBoon: { techLevels: number; rewards: { mineralsGiven: number; reward: number }[] }[];
  };
};

export type MinefieldProfile = {
  safeWarp: number;
  perLyChance: number;
  minDamage: number;
  damagePerEngine: number;
  minDamageRam: number;
  damagePerEngineRam: number;
  sweepFactor: number;
  minDecay: number;
  canDetonate: boolean;
};

/** Scanner, cloak, and fog constants. */
export type GameScan = {
  cloakCap: number;
  wmCloakPercent: number;
  starbaseCloakPercent: number;
  nasRangeFactor: number;
  populationError: number;
  joatPenPerElectronics: number;
  packetPenRange: number;
};

export type GameConfig = {
  schema: "gameConfig";
  schemaVersion: 1;
  nameMax: number;
  startYear: number;
  start: GameStart;
  economy: GameEconomy;
  space: GameSpace;
  scan: GameScan;
  homeworldCaps: Record<SizeName, number>;
  densityFactors: Record<Density, number>;
  positionFactors: Record<PlayerPositions, number>;
  defaults: {
    density: Density;
    playerPositions: PlayerPositions;
    publicPlayerScores: boolean;
    computerAlliances: boolean;
    slowTech: boolean;
    startMode: "normal" | "accelerated";
    maxMinerals: boolean;
  };
  victoryDefaults: {
    ownPlanetsPct: number;
    attainTech: { level: number; fields: number };
    exceedScore: number;
    exceedSecondPlacePct: number;
    productionCapacityK: number;
    capitalShips: number;
    highestScoreAfterYears: number;
    criteriaRequired: number;
    minYears: number;
  };
  victoryRanges: {
    ownPlanetsPct: Range;
    attainTechLevel: Range;
    attainTechFields: Range;
    exceedScore: Range;
    exceedSecondPlacePct: Range;
    productionCapacityK: Range;
    capitalShips: Range;
    highestScoreAfterYears: Range;
    criteriaRequired: Range;
    minYears: Range;
  };
};

export type FieldProblem = { path: string; message: string };

export function defaultRandomEvents(): RandomEventSettings {
  const rates = {} as RandomEventSettings["rates"];
  for (const kind of RANDOM_EVENT_KINDS) rates[kind] = "medium";
  return { schema: "randomEventSettings", schemaVersion: 1, rates };
}

export function defaultVictory(config: GameConfig): VictoryConditions {
  const defaults = config.victoryDefaults;
  return {
    enabled: {
      ownPlanetsPct: defaults.ownPlanetsPct,
      attainTech: { ...defaults.attainTech },
      exceedScore: defaults.exceedScore,
      exceedSecondPlacePct: defaults.exceedSecondPlacePct,
      productionCapacityK: defaults.productionCapacityK,
      capitalShips: defaults.capitalShips,
      highestScoreAfterYears: defaults.highestScoreAfterYears,
    },
    criteriaRequired: defaults.criteriaRequired,
    minYears: defaults.minYears,
    lastPlayerStanding: true,
  };
}

export function defaultGameSettings(config: GameConfig, size: SizeName = "small"): GameSettings {
  return {
    schema: "gameSettings",
    schemaVersion: 1,
    name: "New game",
    size,
    density: config.defaults.density,
    playerPositions: config.defaults.playerPositions,
    seed: 1,
    maxPlayers: 2,
    randomEvents: defaultRandomEvents(),
    publicPlayerScores: config.defaults.publicPlayerScores,
    computerAlliances: config.defaults.computerAlliances,
    slowTech: config.defaults.slowTech,
    startMode: config.defaults.startMode,
    maxMinerals: config.defaults.maxMinerals,
    victory: defaultVictory(config),
    mode: "local",
    teamsWinTogether: true,
  };
}
