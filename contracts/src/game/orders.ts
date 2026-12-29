import type { BattlePlan } from "../battle.js";
import type { ShipDesign } from "../design.js";
import type { Relation } from "./diplomacy.js";
import type { ResearchField } from "./research-state.js";
import type { ProductionTemplate, QueueItem, Waypoint } from "./state.js";

export const ORDER_OPS = [
  "setResearch",
  "setQueue",
  "applyQueueTemplate",
  "setLeftoverToResearch",
  "setPacketTarget",
  "setRouteTarget",
  "saveQueueTemplate",
  "deleteQueueTemplate",
  "setWaypoints",
  "setFleetName",
  "setFleetBattlePlan",
  "setRepeatOrders",
  "splitFleet",
  "splitAll",
  "mergeFleets",
  "transferCargo",
  "createDesign",
  "updateDesign",
  "copyDesign",
  "deleteDesign",
  "setDesignObsolete",
  "createBattlePlan",
  "updateBattlePlan",
  "deleteBattlePlan",
  "setRelation",
  "sendMessage",
  "setMinefieldDetonate",
  "resign",
] as const;

export type OrderOpKind = (typeof ORDER_OPS)[number];

export type OrderOp =
  | { op: "setResearch"; budgetPct: number; allocation: Record<ResearchField, number>; locks?: Record<ResearchField, boolean>; grPrimary?: ResearchField }
  | { op: "setQueue"; planetId: string; items: QueueItem[] }
  | { op: "applyQueueTemplate"; planetIds: string[]; templateId: string }
  | { op: "setLeftoverToResearch"; planetId: string; value: boolean }
  | { op: "setPacketTarget"; planetId: string; targetPlanetId: string | null; warp: number }
  | { op: "setRouteTarget"; planetId: string; targetPlanetId: string | null }
  | { op: "saveQueueTemplate"; template: ProductionTemplate }
  | { op: "deleteQueueTemplate"; id: string }
  | { op: "setWaypoints"; fleetId: string; waypoints: Waypoint[] }
  | { op: "setFleetName"; fleetId: string; name: string }
  | { op: "setFleetBattlePlan"; fleetId: string; planId: string }
  | { op: "setRepeatOrders"; fleetId: string; value: boolean }
  | { op: "splitFleet"; fleetId: string; tokens: { designId: string; quantity: number }[]; newFleetTempId: string; cargoShare?: number }
  | { op: "splitAll"; fleetId: string; tempIdPrefix: string }
  | { op: "mergeFleets"; targetFleetId: string; fleetIds: string[] }
  | { op: "transferCargo"; fleetId: string; to: { planet?: string; fleet?: string }; delta: { i: number; b: number; g: number; colonists: number; fuel: number } }
  | { op: "createDesign"; tempId: string; design: ShipDesign }
  | { op: "updateDesign"; designId: string; design: ShipDesign; version: number }
  | { op: "copyDesign"; designId: string; tempId: string; name?: string }
  | { op: "deleteDesign"; designId: string; confirmDestroy: boolean }
  | { op: "setDesignObsolete"; designId: string; value: boolean }
  | { op: "createBattlePlan"; plan: BattlePlan }
  | { op: "updateBattlePlan"; plan: BattlePlan }
  | { op: "deleteBattlePlan"; planId: string }
  | { op: "setRelation"; playerNum: number; relation: Relation }
  | { op: "sendMessage"; toPlayer: number | "all"; text: string }
  | { op: "setMinefieldDetonate"; minefieldId: string; value: boolean }
  | { op: "resign"; confirm: true };

/**
 * Validation codes for order ops (spec §10.4).
 * unknownOp, tooManyOps, notOwner, missingObject, badTempId, invalidResearch,
 * invalidQueue, arInstallations, unknownDesign, designInvalid, designCap,
 * designLocked, designInUse, unknownPlanet, unknownFleet, unknownTemplate,
 * lockedRelation, unknownPlayer, badRelation, messageTooLong, badPlan,
 * planLimit, resignUnconfirmed, badWaypoint, deferred.
 */
export const ORDER_ERROR_CODES = [
  "unknownOp",
  "tooManyOps",
  "notOwner",
  "missingObject",
  "badTempId",
  "invalidResearch",
  "invalidQueue",
  "arInstallations",
  "unknownDesign",
  "designInvalid",
  "designCap",
  "designLocked",
  "designInUse",
  "unknownPlanet",
  "unknownFleet",
  "unknownTemplate",
  "lockedRelation",
  "unknownPlayer",
  "badRelation",
  "messageTooLong",
  "badPlan",
  "planLimit",
  "resignUnconfirmed",
  "badWaypoint",
  "deferred",
] as const;

export type OrderErrorCode = (typeof ORDER_ERROR_CODES)[number];

export type TurnOrders = {
  schema: "turnOrders";
  schemaVersion: 1;
  gameId: string;
  year: number;
  playerNum: number;
  expectedStateVersion: number;
  ops: OrderOp[];
  submitted: boolean;
};
