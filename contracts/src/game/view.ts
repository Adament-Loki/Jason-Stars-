import type { BattlePlan } from "../battle.js";
import type { ShipDesign } from "../design.js";
import type { Relation } from "./diplomacy.js";
import type { RaceSnapshot } from "./seat.js";
import type { ResearchState } from "./research-state.js";
import type { HazardIntel } from "../events.js";
import type {
  DesignIntel,
  FleetIntel,
  FleetState,
  MineralPacket,
  Minefield,
  PlanetIntel,
  PlanetState,
  Salvage,
} from "./state.js";

export type MinefieldView =
  | Minefield
  | { id: string; owner: number; x: number; y: number; radius: number; kind: string; seenYear: number };

export type ValidationMessage = {
  severity: "error" | "warning";
  code: string;
  message: string;
  path?: string;
};

export type GameEvent = {
  seq: number;
  year: number;
  type: string;
  audience: number[] | "all";
  payload: Record<string, unknown>;
};

export type PlayerView = {
  schema: "playerView";
  schemaVersion: 1;
  gameId: string;
  year: number;
  stateVersion: number;
  rulesVersion: string;
  me: {
    num: number;
    race: RaceSnapshot;
    raceSpec: Record<string, unknown>;
    research: ResearchState;
    relations: Record<string, Relation>;
    battlePlans: BattlePlan[];
    designSlots: { ship: [number, number]; starbase: [number, number] };
    stats: { score: number; rank: number };
  };
  players: { num: number; name: string; raceName: string; color: string; status: "active" | "dead" | "resigned"; score: number }[];
  planets: Array<
    | (PlanetState & { owned: true })
    | { id: string; name: string; x: number; y: number; owned: false; intel: PlanetIntel | null }
  >;
  fleets: Array<(FleetState & { owned: true }) | (FleetIntel & { owned: false })>;
  designs: { own: ShipDesign[]; intel: DesignIntel[] };
  minefields: MinefieldView[];
  wormholes: { id: string; a?: { x: number; y: number }; b?: { x: number; y: number }; stability?: string }[];
  packets: MineralPacket[];
  salvage: Salvage[];
  hazards: HazardIntel[];
  sensors: { x: number; y: number; range: number; penRange: number }[];
  mysteryTraders: { id: string; num: number; x: number; y: number; destination: { x: number; y: number }; warp: number }[];
  messages: GameEvent[];
  battles: { id: string; location: string }[];
  draft: { applied: boolean; draftVersion: number; submitted: boolean };
  derived?: Record<string, unknown>;
};
