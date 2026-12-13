/**
 * Battle wire types. The JSON Schemas in `contracts/schema/battle-*.schema.json`
 * are the documents these types describe. Rules live in
 * `docs/specs/battle-screen-spec.md`.
 */

import type { BattleEnvironment } from "./events.js";

export const BATTLE_SCHEMA_VERSION = 1 as const;

export type Tactic =
  | "disengage"
  | "disengageIfChallenged"
  | "minimizeDamageToSelf"
  | "maximizeNetDamage"
  | "maximizeDamageRatio"
  | "maximizeDamage";

export type FireMode =
  | "attractiveness"
  | "focus"
  | "finishWounded"
  | "spread"
  | "biggestThreat";

export type TargetClass =
  | "none"
  | "any"
  | "starbase"
  | "armed"
  | "bombersFreighters"
  | "unarmed"
  | "fuelTransports"
  | "freighters";

export type HasTrait =
  | "beam"
  | "torpedo"
  | "capitalMissile"
  | "sapper"
  | "gatling"
  | "rangeZero"
  | "bomb"
  | "shields"
  | "noShields"
  | "jammer"
  | "computer";

export type DerivedRole = "screen" | "capital" | "escort" | "bomber" | "freighter";

export type TokenRole =
  | "line"
  | "screen"
  | "flank"
  | "rear"
  | "escort"
  | "skirmisher"
  | "picket";

export type RangeStance =
  | "auto"
  | "maxRange"
  | "allWeapons"
  | "pointBlank"
  | "hold"
  | "exact";

export type AttackWho =
  | "nobody"
  | "enemies"
  | "enemiesAndNeutrals"
  | "everyone"
  | { players: number[] };

export type TargetSelector = {
  class?: TargetClass;
  hullType?: string[];
  hullId?: string[];
  designId?: string[];
  sizeRank?: { min?: number; max?: number };
  has?: HasTrait[];
  role?: DerivedRole[];
  damaged?: boolean;
  player?: number[];
};

export type OwnSelector = {
  designId?: string[];
  hullId?: string[];
  hullType?: string[];
  has?: HasTrait[];
};

export type RangeOrder = {
  stance?: RangeStance;
  distance?: number;
};

export type RetreatCondition =
  | { armorLostPct: number }
  | { shipsLostPct: number }
  | { shieldsDown: true }
  | { armorDamaged: true }
  | { outnumbered: { ratio: number } }
  | { round: { gte: number } }
  | { designLost: string }
  | { alliesRetreating: true };

export type Retreat = {
  mode?: "any" | "all";
  scope?: "token" | "fleet";
  when?: RetreatCondition[];
};

export type PlanPatch = {
  targets?: TargetSelector[];
  tactic?: Tactic;
  fireMode?: FireMode;
  range?: RangeOrder;
  retreat?: Retreat;
};

export type TokenOverride = {
  match: OwnSelector;
  role?: TokenRole;
  patch?: PlanPatch;
};

export type SlotRule = {
  weaponKind?: "beam" | "torpedo" | "sapper" | "gatling" | "capitalMissile";
  componentId?: string;
  targets?: TargetSelector[];
  fireMode?: FireMode;
  holdFire?: boolean;
};

export type HoldFire = {
  untilRound?: number;
  untilFiredUpon?: boolean;
};

export type AvoidRule = {
  match: TargetSelector;
  extraSquares?: number;
};

export type StarbaseEngage = {
  engage?: "always" | "afterShieldsDown" | "never";
  avoidRange?: boolean;
};

export type Formation = {
  keep?: boolean;
  stationWeight?: number;
  deployWithPlayer?: number;
};

export type Escort = {
  protect: OwnSelector;
  radius?: number;
  intercept?: boolean;
};

export type PlanCondition =
  | { enemyHas: { has: HasTrait[] } }
  | { enemyCount: { match?: TargetSelector; gte?: number; lte?: number } }
  | { ownArmorPct: { lte: number } }
  | { round: { gte?: number; lte?: number } }
  | { starbasePresent: true }
  | { enemyFasterThanUs: true }
  | { enemyOutrangesUs: true }
  | { shieldsDown: "self" | "enemy" }
  | { and: PlanCondition[] }
  | { or: PlanCondition[] }
  | { not: PlanCondition };

export type PlanRule = {
  if: PlanCondition;
  then: PlanPatch;
  once?: boolean;
};

/** Stored plan. Fields marked LATER in the schema are kept and ignored by engine v1. */
export type BattlePlan = {
  schemaVersion: typeof BATTLE_SCHEMA_VERSION;
  id: string;
  name: string;
  isDefault?: boolean;
  builtIn?: boolean;
  notes?: string;
  targets: TargetSelector[];
  tactic: Tactic;
  attackWho: AttackWho;
  dumpCargo?: boolean;
  fireMode?: FireMode;
  range?: RangeOrder;
  retreat?: Retreat;
  tokenOverrides?: TokenOverride[];
  slotRules?: SlotRule[];
  holdFire?: HoldFire;
  avoid?: AvoidRule[];
  starbase?: StarbaseEngage;
  formation?: Formation;
  escort?: Escort;
  rules?: PlanRule[];
};

export type RelationStatus = "enemy" | "neutral" | "friend";

export type Cargo = {
  ironium: number;
  boranium: number;
  germanium: number;
  colonists: number;
};

export type BattleSetup = {
  schemaVersion: typeof BATTLE_SCHEMA_VERSION;
  seed: number;
  location:
    | { kind: "planet"; planetId: string; name?: string }
    | { kind: "deepSpace"; name?: string };
  players: BattleSetupPlayer[];
  relations?: { a: number; b: number; status: RelationStatus }[];
  designs: BattleSetupDesign[];
  fleets: BattleSetupFleet[];
  starbase?: { owner: number; designId: string; planId?: string };
  plans: { owner: number; plan: BattlePlan }[];
  options?: { recordDecisions?: boolean };
  environment?: BattleEnvironment;
};

export type BattleSetupPlayer = {
  num: number;
  name: string;
  race: { prt: string; lrts: string[] };
  color?: string;
};

export type BattleSetupDesign = {
  id: string;
  owner: number;
  name: string;
  hullId: string;
  slots: { slotIndex: number; componentId: string; count: number }[];
};

export type BattleSetupFleet = {
  id: string;
  owner: number;
  fleetNum: number;
  planId: string;
  cargo: Cargo;
  tokens: {
    designId: string;
    quantity: number;
    quantityDamaged: number;
    damagePerShip: number;
  }[];
};

export type Point = [number, number];

export type BattleEndReason = "roundLimit" | "oneSideLeft" | "noHostility";

export type ResolvedPlan = {
  tactic: Tactic;
  targets: TargetSelector[];
  attackWho: AttackWho;
  dumpCargo?: boolean;
  fireMode?: FireMode;
  range?: RangeOrder;
  retreat?: Retreat;
};

export type RecordWeapon = {
  slot: number;
  componentId: string;
  count: number;
  rangeB: number;
  initiative: number;
  power?: number;
  kind?: "beam" | "torpedo";
  accuracy?: number;
  gatling?: boolean;
  sapper?: boolean;
  capitalMissile?: boolean;
  disabled?: boolean;
};

export type RecordToken = {
  id: number;
  player: number;
  fleetId: string;
  designId: string;
  designName: string;
  hullId: string;
  hullType?: string;
  start: Point;
  quantity: number;
  quantityDamaged: number;
  damagePerShip: number;
  armorPerShip: number;
  shieldPool: number;
  initiative: number;
  movementQb: number;
  mass: number;
  isStarbase: boolean;
  weapons: RecordWeapon[];
  plan: ResolvedPlan;
};

export type TargetAfter = {
  quantity: number;
  quantityDamaged: number;
  damagePct: number;
  shieldPool: number;
};

export type BattleEvent =
  | { seq: number; type: "move"; token: number; from: Point; to: Point }
  | {
      seq: number;
      type: "beam";
      token: number;
      slot: number;
      target: number;
      from: Point;
      to: Point;
      distance: number;
      shieldDmg: number;
      armorDmg: number;
      killed: number;
      targetAfter: TargetAfter;
    }
  | {
      seq: number;
      type: "torpedo";
      token: number;
      slot: number;
      target: number;
      fired: number;
      hits: number;
      misses: number;
      shieldDmg: number;
      armorDmg: number;
      killed: number;
      targetAfter: TargetAfter;
    }
  | { seq: number; type: "destroyed"; token: number }
  | {
      seq: number;
      type: "tacticChange";
      token: number;
      from: Tactic;
      to: Tactic;
      reason: string;
    }
  | { seq: number; type: "planChange"; token: number; reason: string }
  | { seq: number; type: "retreated"; token: number }
  | { seq: number; type: "shieldRegen"; token: number; amount: number }
  | {
      seq: number;
      type: "decision";
      token: number;
      chosenTarget: number;
      selectorIndex: number;
      reason: string;
    };

export type Minerals = {
  ironium: number;
  boranium: number;
  germanium: number;
};

export type PlayerBattleResult = {
  shipsStart: number;
  shipsLost: number;
  shipsRetreated: number;
  damageDealt: number;
  damageTaken: number;
  resourcesLost: number;
  mineralsLost: Minerals;
};

export type BattleRecord = {
  schemaVersion: typeof BATTLE_SCHEMA_VERSION;
  engineVersion: string;
  configHash: string;
  seed: number;
  banner?: string;
  board: { width: number; height: number };
  scale: { range: number; movement: number };
  /**
   * Spec section 7 lists `rounds` twice. `max` is the clock (`rounds.max`).
   * `log` is the round-by-round event list.
   */
  rounds: { max: number; log: { round: number; events: BattleEvent[] }[] };
  players: {
    num: number;
    name: string;
    anchor: Point;
    participant: boolean;
    color?: string;
  }[];
  hostility: Record<string, number[]>;
  tokens: RecordToken[];
  excluded?: { player: number; fleetId: string; designId: string; quantity: number }[];
  starbase?: { adoptedFromFleetId?: string };
  result: {
    endReason: BattleEndReason;
    roundsFought: number;
    byPlayer: Record<string, PlayerBattleResult>;
    survivors: {
      token: number;
      quantity: number;
      quantityDamaged: number;
      damagePerShip: number;
    }[];
    salvage: Minerals & { depositedOnPlanet: boolean };
    cargoLost: Record<string, Cargo>;
    techGainCandidates: { player: number; fromDesigns: string[] }[];
  };
};

export type ArmorPrecision = "exact" | 512;

export type TokenAdmission = "armedThenCost" | "fleetNumber";

export type BattleConfig = {
  schemaVersion: typeof BATTLE_SCHEMA_VERSION;
  featureFlags: { battleLab: boolean };
  board: { width: number; height: number; startGap: number };
  scale: { range: number; movement: number; pointBlankRange: number };
  rounds: { max: number };
  tokens: { max: number };
  movement: { massVariance: number; disengageMovesS: number };
  speed: { minMq: number; maxMq: number; cargoDumpPenaltyMq: number };
  beam: { rangeDropoff: number };
  torpedo: {
    missSplash: number;
    expectedValueAbove: number;
    minAccuracy: number;
    capitalMissileMultiplier: number;
  };
  jammer: { cap: number; starbaseMultiplier: number };
  starbase: {
    rangeBonusS: number;
    canInitiate: boolean;
    adoptOwnerFleetPlan: boolean;
    adoptAlliedFleetPlan: boolean;
  };
  initiative: { max: number };
  exploits: {
    armorPrecision: ArmorPrecision;
    respectStarbaseRangeBonus: boolean;
    tokenAdmission: TokenAdmission;
    deflectorIntegerRounding: boolean;
    accountForTorpedoKillCap: boolean;
  };
  plans: {
    maxPerPlayer: number;
    maxTargets: number;
    screenCostFraction: number;
    outnumberedDefaultRatio: number;
  };
  salvage: { fraction: number };
  race: {
    RegeneratingShields: {
      shieldBonus: number;
      armorPenalty: number;
      regenPerRound: number;
    };
    AdvancedCapitalShips: { armorBonus: number; hulls: string[] };
    NoCapitalShipMissiles: { beamBonus: number };
  };
  sandbox: { defaultSeeds: number; maxSeeds: number };
  viewer: { msPerPhase: number; roundTicks: number };
};
