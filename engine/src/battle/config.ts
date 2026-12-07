import type { BattleConfig } from "@jason-stars/contracts";

/** Live game config. Kept in step with tech-tree/scale42/battle.config.json. */
export const defaultBattleConfig: BattleConfig = {
  schemaVersion: 1,
  featureFlags: { battleLab: false },
  board: { width: 20, height: 20, startGap: 15 },
  scale: { range: 1, movement: 1, pointBlankRange: 0 },
  rounds: { max: 22 },
  tokens: { max: 256 },
  movement: { massVariance: 0.15, disengageMovesS: 7 },
  speed: { minMq: 2, maxMq: 16, cargoDumpPenaltyMq: 1 },
  beam: { rangeDropoff: 0.1 },
  torpedo: {
    missSplash: 0.125,
    expectedValueAbove: 0,
    minAccuracy: 0.01,
    capitalMissileMultiplier: 2,
  },
  jammer: { cap: 0.95, starbaseMultiplier: 0.75 },
  starbase: {
    rangeBonusS: 1,
    canInitiate: false,
    adoptOwnerFleetPlan: true,
    adoptAlliedFleetPlan: false,
  },
  initiative: { max: 63 },
  exploits: {
    armorPrecision: "exact",
    respectStarbaseRangeBonus: true,
    tokenAdmission: "armedThenCost",
    deflectorIntegerRounding: false,
    accountForTorpedoKillCap: false,
  },
  plans: { maxPerPlayer: 32, maxTargets: 8, screenCostFraction: 0.15, outnumberedDefaultRatio: 3 },
  salvage: { fraction: 0.3333333333 },
  race: {
    RegeneratingShields: { shieldBonus: 0.5, armorPenalty: 0.5, regenPerRound: 0.15 },
    AdvancedCapitalShips: { armorBonus: 0.25, hulls: ["cruiser", "battleship", "dreadnought"] },
    NoCapitalShipMissiles: { beamBonus: 0.2 },
  },
  sandbox: { defaultSeeds: 25, maxSeeds: 500 },
  viewer: { msPerPhase: 400, roundTicks: 22 },
};

export const parityBattleConfig: BattleConfig = {
  ...defaultBattleConfig,
  board: { width: 10, height: 10, startGap: 7 },
  rounds: { max: 16 },
  speed: { ...defaultBattleConfig.speed, maxMq: 10 },
  torpedo: { ...defaultBattleConfig.torpedo, expectedValueAbove: 200 },
  exploits: {
    ...defaultBattleConfig.exploits,
    armorPrecision: 512,
    respectStarbaseRangeBonus: false,
    tokenAdmission: "fleetNumber",
  },
  viewer: { msPerPhase: 400, roundTicks: 16 },
};

export function resolveConfig(override?: Partial<BattleConfig> | BattleConfig): BattleConfig {
  if (!override) return defaultBattleConfig;
  return {
    ...defaultBattleConfig,
    ...override,
    featureFlags: { ...defaultBattleConfig.featureFlags, ...override.featureFlags },
    board: { ...defaultBattleConfig.board, ...override.board },
    scale: { ...defaultBattleConfig.scale, ...override.scale },
    rounds: { ...defaultBattleConfig.rounds, ...override.rounds },
    tokens: { ...defaultBattleConfig.tokens, ...override.tokens },
    movement: { ...defaultBattleConfig.movement, ...override.movement },
    speed: { ...defaultBattleConfig.speed, ...override.speed },
    beam: { ...defaultBattleConfig.beam, ...override.beam },
    torpedo: { ...defaultBattleConfig.torpedo, ...override.torpedo },
    jammer: { ...defaultBattleConfig.jammer, ...override.jammer },
    starbase: { ...defaultBattleConfig.starbase, ...override.starbase },
    initiative: { ...defaultBattleConfig.initiative, ...override.initiative },
    exploits: { ...defaultBattleConfig.exploits, ...override.exploits },
    plans: { ...defaultBattleConfig.plans, ...override.plans },
    salvage: { ...defaultBattleConfig.salvage, ...override.salvage },
    race: {
      RegeneratingShields: {
        ...defaultBattleConfig.race.RegeneratingShields,
        ...override.race?.RegeneratingShields,
      },
      AdvancedCapitalShips: {
        ...defaultBattleConfig.race.AdvancedCapitalShips,
        ...override.race?.AdvancedCapitalShips,
      },
      NoCapitalShipMissiles: {
        ...defaultBattleConfig.race.NoCapitalShipMissiles,
        ...override.race?.NoCapitalShipMissiles,
      },
    },
    sandbox: { ...defaultBattleConfig.sandbox, ...override.sandbox },
    viewer: { ...defaultBattleConfig.viewer, ...override.viewer },
  };
}
