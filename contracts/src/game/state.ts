import type { BattlePlan, BattleRecord } from "../battle.js";
import type { ShipDesign } from "../design.js";
import type { Hazard, HazardIntel, ScheduledEvent, WormholePair } from "../events.js";
import type { Size } from "../index.js";
import type { InitialDiplomacy, Relation } from "./diplomacy.js";
import type { GameStatus } from "./game.js";
import type { RandomEventSettings } from "../events.js";
import type { VictoryConditions } from "./victory.js";
import type { ResearchState } from "./research-state.js";
import type { RaceSnapshot, Seat } from "./seat.js";

export type Minerals = { ironium: number; boranium: number; germanium: number };
export type Env = { grav: number; temp: number; rad: number };
export type MineralsPct = { i: number; b: number; g: number };

export type QueueAllocation = { resources: number; ironium: number; boranium: number; germanium: number };

export type QueueItem = (
  | { kind: "autoMines" | "autoFactories" | "autoDefenses" | "autoAlchemy" | "autoMaxTerraform" | "autoMinTerraform" | "autoPackets"; quantity: number }
  | { kind: "mines" | "factories" | "defenses" | "alchemy" | "terraform" | "scanner"; quantity: number }
  | { kind: "ship"; designId: string; quantity: number }
  | { kind: "starbase"; designId: string; quantity: 1 }
  | { kind: "packet"; mix: "ironium" | "boranium" | "germanium" | "mixed"; quantity: number }
) & { allocated?: QueueAllocation };

export type PlanetState = {
  id: string;
  name: string;
  x: number;
  y: number;
  homeworld: boolean;
  owner: number | null;
  env: Env;
  baseEnv: Env;
  conc: Minerals;
  surface: Minerals;
  population: number;
  factories: number;
  mines: number;
  defenses: number;
  scanner: boolean;
  starbase: { designId: string; damage: number } | null;
  queue: QueueItem[];
  leftoverToResearch: boolean;
  packetTarget: { planetId: string; warp: number } | null;
  routeTarget: string | null;
  terraformedDelta: Env;
  bombedThisYear: boolean;
  settledYear: number | null;
  /** Mine-years toward the next concentration drop, one counter per mineral. */
  mineYears: Minerals;
};

export type TransportAction =
  | "none"
  | "loadAll"
  | "unloadAll"
  | "loadAmount"
  | "unloadAmount"
  | "fillPercent"
  | "waitPercent"
  | "loadDunnage"
  | "setAmountTo"
  | "setWaypointTo";

export type TransportOp = { action: TransportAction; amount?: number };

export type WaypointTask =
  | { kind: "none" }
  | { kind: "colonize" }
  | { kind: "remoteMine" }
  | { kind: "scrap" }
  | { kind: "transport"; ops: Record<"ironium" | "boranium" | "germanium" | "colonists" | "fuel", TransportOp> }
  | { kind: "merge"; fleetId: string }
  | { kind: "layMines"; years: number | "indefinite" }
  | { kind: "patrol"; rangeLy: number | "any"; warp: number }
  | { kind: "route" }
  | { kind: "transferFleet"; toPlayer: number };

export type WaypointTarget =
  | { kind: "planet"; id: string }
  | { kind: "fleet"; id: string }
  | { kind: "space"; x: number; y: number }
  | { kind: "wormhole"; id: string; end: "a" | "b" }
  | { kind: "mysteryTrader" };

export type Waypoint = {
  target: WaypointTarget;
  warp: number | "stargate";
  task: WaypointTask;
};

export type FleetState = {
  id: string;
  owner: number;
  name: string;
  num: number;
  x: number;
  y: number;
  orbiting: string | null;
  tokens: { designId: string; quantity: number; damagedQuantity: number; damagePerShip: number }[];
  cargo: { ironium: number; boranium: number; germanium: number; colonists: number };
  fuel: number;
  waypoints: Waypoint[];
  battlePlanId: string;
  repeatOrders: boolean;
  heading: { dx: number; dy: number; warp: number } | null;
  age: number;
  idleTurns: number;
};

export type Minefield = {
  id: string;
  owner: number;
  kind: "standard" | "heavy" | "speedTrap";
  x: number;
  y: number;
  mines: number;
  detonating: boolean;
};

export type MineralPacket = {
  id: string;
  owner: number;
  x: number;
  y: number;
  destPlanetId: string;
  warp: number;
  driverWarp: number;
  cargo: { i: number; b: number; g: number };
  launchedYear: number;
};

export type Salvage = {
  id: string;
  owner: number;
  x: number;
  y: number;
  cargo: { i: number; b: number; g: number };
  createdYear: number;
};

export type StoredBattle = {
  id: string;
  year: number;
  locationId: string;
  audiences: number[];
  record: BattleRecord;
};

export type MysteryTrader = {
  id: string;
  num: number;
  x: number;
  y: number;
  destination: { x: number; y: number };
  warp: number;
  requestedBoonKt: number;
  rewardType: "research" | "part" | "ships" | "genesis" | "jumpGate";
  rewardPartId?: string;
  playersRewarded: number[];
  spawnedYear: number;
};

export type MysteryTraderState = { traders: MysteryTrader[]; nextNum: number };

export type PlanetIntel = {
  planetId: string;
  reportYear: number;
  owner: number | null;
  ownerKnown: boolean;
  env?: Env;
  conc?: MineralsPct;
  surface?: MineralsPct;
  population?: number;
  starbase?: { designName: string; hullId: string };
  defensesPct?: number;
  habForMe?: number;
};

export type FleetIntel = {
  id: string;
  owner: number;
  x: number;
  y: number;
  heading: { dx: number; dy: number; warp: number } | null;
  designs: { designId: string; count: number }[];
  massKt: number;
};

export type DesignIntel = {
  id: string;
  owner: number;
  name: string;
  hullId: string;
  slots: ShipDesign["slots"] | null;
};

export type PacketIntel = MineralPacket;
export type SalvageIntel = Salvage;

export type PlayerIntel = {
  planets: Record<string, PlanetIntel>;
  fleets: FleetIntel[];
  designs: Record<string, DesignIntel>;
  players: Record<string, { name: string; raceName: string; prt?: string; seenYear: number }>;
  minefields: Record<string, { owner: number; x: number; y: number; radius: number; kind: string; seenYear: number }>;
  wormholes: Record<string, { a?: { x: number; y: number }; b?: { x: number; y: number }; stability?: string; seenYear: number }>;
  packets: PacketIntel[];
  salvage: SalvageIntel[];
  hazards: Record<string, HazardIntel>;
};

export type ProductionTemplate = { id: string; name: string; items: QueueItem[] };

export type PlayerState = {
  num: number;
  name: string;
  race: RaceSnapshot;
  raceSpec: Record<string, unknown>;
  research: ResearchState;
  relations: Record<string, Relation>;
  battlePlans: BattlePlan[];
  productionTemplates: ProductionTemplate[];
  designSlotBonus: { ship: number; starbase: number };
  mtPartsOwned: string[];
  techGainedFromBattle: string[];
  intel: PlayerIntel;
  stats: { score: number; rank: number; resources: number; planets: number; ships: Record<string, number>; techSum: number };
  status: "active" | "dead" | "resigned";
  achievedVictory: boolean;
};

export type GameState = {
  schema: "gameState";
  schemaVersion: 1;
  engineVersion: string;
  rulesVersion: string;
  gameSeed: number;
  year: number;
  stateVersion: number;
  size: Size;
  settingsHash: string;
  /** Copied from settings at creation so a turn can price research without the settings document. */
  slowTech: boolean;
  /** Copied from settings at creation so colonization can roll artifacts without the settings document. */
  randomEvents: RandomEventSettings;
  /** Copied from settings at creation so a turn can judge victory without the settings document. */
  victory?: VictoryConditions;
  status: GameStatus;
  winners: number[];
  seats: Seat[];
  initialDiplomacy: InitialDiplomacy;
  players: PlayerState[];
  planets: PlanetState[];
  fleets: FleetState[];
  designs: ShipDesign[];
  minefields: Minefield[];
  packets: MineralPacket[];
  salvage: Salvage[];
  battles: StoredBattle[];
  wormholes: WormholePair[];
  mysteryTrader: MysteryTraderState | null;
  hazards: Hazard[];
  scheduledEvents: ScheduledEvent[];
  nextId: { fleet: number; design: number; minefield: number; packet: number; salvage: number; battle: number };
};
