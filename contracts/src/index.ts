import { parseRandomEventSettings, type Hazard, type RandomEventSettings, type WormholePair } from "./events.js";
import { DENSITIES, PLAYER_POSITIONS, type Density, type PlayerPositions } from "./game/settings.js";

export const SCHEMA_VERSION = 1 as const;

/** Inclusive uint32 range. The generator feeds the seed to mulberry32. */
export const SEED_MIN = 0;
export const SEED_MAX = 0xffffffff;

export const SIZE_NAMES = ["small", "medium", "large", "huge"] as const;

export type SizeName = (typeof SIZE_NAMES)[number];

export type Size = {
  name: SizeName;
  x: number;
  y: number;
  /** Left and right are the same edge. Travel uses the shorter way around. */
  wrapX: boolean;
  /** Top and bottom are the same edge. Travel uses the shorter way around. */
  wrapY: boolean;
  /** Most homeworlds this map will designate, one per player. */
  maxPlayers: number;
};

/** Inclusive environment scale. Base radiation, gravity, and temperature use it. */
export const ATTRIBUTE_MIN = -200;
export const ATTRIBUTE_MAX = 200;

/** Inclusive mineral concentration, in percent. */
export const CONCENTRATION_MIN = 5;
export const CONCENTRATION_MAX = 100;

/** Surface kilotons at {@link CONCENTRATION_MAX}. Concentration 5% has none. */
export const SURFACE_MAX_KT = 1500;

/**
 * One mineral on a planet.
 * `concentration` is an integer percent. `surfaceKt` follows it:
 * 5% is 0 kt and 100% is 1,500 kt.
 */
export type MineralDeposit = {
  surfaceKt: number;
  concentration: number;
};

/**
 * One planet. The three base fields are the environment at creation,
 * each an integer from -200 through 200. Iron, boron, and germanium
 * are the minerals that can be mined there. `name` is generated with
 * the universe seed. `homeworld` is true for one starting world per player.
 */
export type Planet = {
  id: string;
  name: string;
  x: number;
  y: number;
  homeworld: boolean;
  baseRadiation: number;
  baseGravity: number;
  baseTemperature: number;
  iron: MineralDeposit;
  boron: MineralDeposit;
  germanium: MineralDeposit;
};

export type Wormhole = {
  id: string;
  x: number;
  y: number;
};

export type Fleet = {
  id: string;
  x: number;
  y: number;
};

export type MysteryTraderFleet = {
  id: string;
  x: number;
  y: number;
};

export type MineField = {
  id: string;
  x: number;
  y: number;
};

export type Universe = {
  schema: "universe";
  schemaVersion: typeof SCHEMA_VERSION;
  size: Size;
  seed: number;
  planets: Planet[];
  wormholes: Wormhole[];
  fleets: Fleet[];
  mysteryTraderFleets: MysteryTraderFleet[];
  mineFields: MineField[];
  /** Present only when generation received event rates that are not all off. */
  hazards?: Hazard[];
  wormholePairs?: WormholePair[];
  /** Present only when homeworld spacing had to shrink to seat every player. */
  homeworldsRelaxed?: boolean;
};

export type UniverseRequest = {
  schema: "universeRequest";
  schemaVersion: typeof SCHEMA_VERSION;
  size: SizeName;
  seed: number;
  /** Players to seat. Omitted means the size's maxPlayers. */
  players?: number;
  /** Omitted, or every rate Off, leaves the universe document unchanged. */
  events?: RandomEventSettings;
  /** Omitted means normal. */
  density?: Density;
  /** Omitted means moderate. */
  playerPositions?: PlayerPositions;
};

export type UniverseCatalog = {
  schema: "universeCatalog";
  schemaVersion: typeof SCHEMA_VERSION;
  sizes: Size[];
};

/** The committed universe, or null when nothing has been generated. */
export type UniverseSnapshot = {
  schema: "universeSnapshot";
  schemaVersion: typeof SCHEMA_VERSION;
  universe: Universe | null;
};

export type ErrorReason =
  | "bodyInvalid"
  | "sizeUnknown"
  | "seedInvalid"
  | "playersInvalid"
  | "notFound"
  | "generationFailed";

export type ErrorCode = "invalidMessage";

export type ErrorDocument = {
  schema: "error";
  schemaVersion: typeof SCHEMA_VERSION;
  code: ErrorCode;
  reason: ErrorReason;
};

export type RequestRejection = "bodyInvalid" | "sizeUnknown" | "seedInvalid" | "playersInvalid";

export function isSizeName(value: string): value is SizeName {
  return (SIZE_NAMES as readonly string[]).includes(value);
}

export function errorDocument(code: ErrorCode, reason: ErrorReason): ErrorDocument {
  return {
    schema: "error",
    schemaVersion: SCHEMA_VERSION,
    code,
    reason,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Strict parse of one universe generation request.
 * Unknown properties and the wrong schema are rejected.
 */
export function parseUniverseRequest(
  input: unknown,
): { ok: true; value: UniverseRequest } | { ok: false; reason: RequestRejection } {
  if (!isRecord(input)) return { ok: false, reason: "bodyInvalid" };

  const allowed = new Set(["schema", "schemaVersion", "size", "seed", "players", "events", "density", "playerPositions"]);
  for (const key of Object.keys(input)) {
    if (!allowed.has(key)) return { ok: false, reason: "bodyInvalid" };
  }

  if (input.schema !== "universeRequest" || input.schemaVersion !== SCHEMA_VERSION) {
    return { ok: false, reason: "bodyInvalid" };
  }

  if (typeof input.size !== "string" || !isSizeName(input.size)) {
    return { ok: false, reason: "sizeUnknown" };
  }

  if (!isSeed(input.seed)) return { ok: false, reason: "seedInvalid" };

  let events: RandomEventSettings | undefined;
  if (input.events !== undefined) {
    const parsedEvents = parseRandomEventSettings(input.events);
    if (!parsedEvents.ok) return { ok: false, reason: "bodyInvalid" };
    events = parsedEvents.value;
  }

  let players: number | undefined;
  if (input.players !== undefined) {
    if (
      typeof input.players !== "number" ||
      !Number.isInteger(input.players) ||
      input.players < 1 ||
      input.players > 30
    ) {
      return { ok: false, reason: "playersInvalid" };
    }
    players = input.players;
  }

  let density: Density | undefined;
  if (input.density !== undefined) {
    if (typeof input.density !== "string" || !(DENSITIES as readonly string[]).includes(input.density)) {
      return { ok: false, reason: "bodyInvalid" };
    }
    density = input.density as Density;
  }

  let playerPositions: PlayerPositions | undefined;
  if (input.playerPositions !== undefined) {
    if (typeof input.playerPositions !== "string" || !(PLAYER_POSITIONS as readonly string[]).includes(input.playerPositions)) {
      return { ok: false, reason: "bodyInvalid" };
    }
    playerPositions = input.playerPositions as PlayerPositions;
  }

  return {
    ok: true,
    value: {
      schema: "universeRequest",
      schemaVersion: SCHEMA_VERSION,
      size: input.size,
      seed: input.seed,
      ...(players === undefined ? {} : { players }),
      ...(events === undefined ? {} : { events }),
      ...(density === undefined ? {} : { density }),
      ...(playerPositions === undefined ? {} : { playerPositions }),
    },
  };
}

export type {
  BattleEnvironment,
  EventRate,
  Hazard,
  HazardIntel,
  HazardKind,
  RandomEventKind,
  RandomEventMessageType,
  RandomEventSettings,
  ScheduledEvent,
  WormholeIntel,
  WormholePair,
  WormholeStability,
} from "./events.js";
export {
  EVENT_RATES,
  RANDOM_EVENT_KINDS,
  RANDOM_EVENT_MESSAGE_TYPES,
  WORMHOLE_STABILITIES,
  parseRandomEventSettings,
} from "./events.js";

export { BATTLE_SCHEMA_VERSION } from "./battle.js";
export type {
  DesignCode,
  DesignContext,
  DesignCost,
  DesignMessage,
  DesignRange,
  DesignSlot,
  DesignSpec,
  DesignSummary,
  DesignerSession,
  DesignWeapon,
  EngineAdvice,
  FieldCode,
  HullPack,
  HullPackHull,
  RaceDesignModifiers,
  Requirements,
  ShipDesign,
  ShipDesignFile,
  StatRow,
  TechLevels,
} from "./design.js";
export { foldRecord, lastSeq } from "./battle-fold.js";
export type { FoldedBattle, FoldedToken } from "./battle-fold.js";
export type {
  ArmorPrecision,
  AttackWho,
  AvoidRule,
  BattleConfig,
  BattleEndReason,
  BattleEvent,
  BattlePlan,
  BattleRecord,
  BattleSetup,
  BattleSetupDesign,
  BattleSetupFleet,
  BattleSetupPlayer,
  Cargo,
  DerivedRole,
  Escort,
  FireMode,
  Formation,
  HasTrait,
  HoldFire,
  Minerals,
  OwnSelector,
  PlanCondition,
  PlanPatch,
  PlanRule,
  PlayerBattleResult,
  Point,
  RangeOrder,
  RangeStance,
  RecordToken,
  RecordWeapon,
  RelationStatus,
  ResolvedPlan,
  Retreat,
  RetreatCondition,
  SlotRule,
  StarbaseEngage,
  TargetAfter,
  TargetClass,
  TargetSelector,
  Tactic,
  TokenAdmission,
  TokenOverride,
  TokenRole,
} from "./battle.js";

export type {
  AiPersona,
  Field8,
  PersonaAxes,
  PersonaChoice,
  PersonaPreset,
  SeatAi,
} from "./game/ai.js";
export { PERSONA_AXES, PERSONA_PRESETS, RESEARCH_FIELDS, personaFor } from "./game/ai.js";
export type { InitialDiplomacy, InitialRelation, Relation } from "./game/diplomacy.js";
export { buildInitialDiplomacy } from "./game/diplomacy.js";
export type { GameStatus, GameSummary } from "./game/game.js";
export type { ResearchField, ResearchState } from "./game/research-state.js";
export { RESEARCH_STATE_FIELDS } from "./game/research-state.js";
export type {
  DesignIntel,
  Env,
  FleetIntel,
  FleetState,
  GameState,
  Minefield,
  MineralPacket,
  MysteryTrader,
  MysteryTraderState,
  PacketIntel,
  PlanetIntel,
  PlanetState,
  PlayerIntel,
  PlayerState,
  ProductionTemplate,
  QueueItem,
  Salvage,
  StoredBattle,
  TransportOp,
  SalvageIntel,
  Waypoint,
  WaypointTask,
  WaypointTarget,
} from "./game/state.js";
export type { OrderErrorCode, OrderOp, OrderOpKind, TurnOrders } from "./game/orders.js";
export { ORDER_ERROR_CODES, ORDER_OPS } from "./game/orders.js";
export type { GameEvent, MinefieldView, PlayerView, ValidationMessage } from "./game/view.js";
export type { RaceMeta, RaceSnapshot, RaceSource, Seat, SeatKind } from "./game/seat.js";
export { ALLIANCE_LABELS, TEAM_LABELS } from "./game/seat.js";
export type {
  Density,
  FieldProblem,
  GameConfig,
  GameEconomy,
  GameSpace,
  GameScan,
  GameSettings,
  MinefieldProfile,
  MineralCost,
  PlayerPositions,
  Range,
} from "./game/settings.js";
export {
  DENSITIES,
  PLAYER_POSITIONS,
  defaultGameSettings,
  defaultRandomEvents,
  defaultVictory,
} from "./game/settings.js";
export type { VictoryConditions } from "./game/victory.js";
export { parseGameConfig, seatWarnings, validateGameSettings, validateSeats, withUniqueRaceNames } from "./game/validate.js";

export function isSeed(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= SEED_MIN &&
    value <= SEED_MAX
  );
}
