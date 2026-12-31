import type { DesignSummary, PlayerView, ShipDesign, TransportOp, Waypoint, WaypointTask } from "@jason-stars/contracts";

export type TransportAction = TransportOp["action"];

export const CARGO_BAR_PERCENT_MAX = 100;
export const DEFAULT_LAY_MINES_YEARS = 1;
export const DEFAULT_PATROL_RANGE_LY = 50;
export const DEFAULT_PATROL_WARP = 6;
export const MIN_WAYPOINT_INDEX = 1;

export const TASK_KINDS: WaypointTask["kind"][] = [
  "none",
  "colonize",
  "remoteMine",
  "scrap",
  "transport",
  "merge",
  "layMines",
  "patrol",
  "route",
  "transferFleet",
];

export const TASK_LABEL: Record<WaypointTask["kind"], string> = {
  none: "No task",
  colonize: "Colonize",
  remoteMine: "Remote mining",
  scrap: "Scrap fleet",
  transport: "Transport",
  merge: "Merge with fleet",
  layMines: "Lay mines",
  patrol: "Patrol",
  route: "Route",
  transferFleet: "Give fleet",
};

export const TRANSPORT_ACTIONS: TransportAction[] = [
  "none",
  "loadAll",
  "unloadAll",
  "loadAmount",
  "unloadAmount",
  "fillPercent",
  "waitPercent",
  "loadDunnage",
  "setAmountTo",
  "setWaypointTo",
];

export const TRANSPORT_ACTION_LABEL: Record<TransportAction, string> = {
  none: "Leave unchanged",
  loadAll: "Load all",
  unloadAll: "Unload all",
  loadAmount: "Load amount",
  unloadAmount: "Unload amount",
  fillPercent: "Fill percent",
  waitPercent: "Wait for percent",
  loadDunnage: "Load dunnage",
  setAmountTo: "Set amount to",
  setWaypointTo: "Set waypoint to",
};

export const CARGO_KINDS = ["ironium", "boranium", "germanium", "colonists", "fuel"] as const;
export type CargoKind = (typeof CARGO_KINDS)[number];

export const CARGO_LABEL: Record<CargoKind, string> = {
  ironium: "Ironium",
  boranium: "Boranium",
  germanium: "Germanium",
  colonists: "Colonists",
  fuel: "Fuel",
};

export type RouteLegEstimate = {
  distanceLy: number;
  warp: number;
  years: number;
  fuelMg: number;
  fuelOut: boolean;
  expectedHits: number;
  shortcut: { id: string; distance: number } | null;
};

export function taskLabel(task: WaypointTask): string {
  return TASK_LABEL[task.kind];
}

export function fleetPlaceLabel(view: PlayerView, fleet: { orbiting: string | null; x: number; y: number }): string {
  if (fleet.orbiting) {
    const planet = view.planets.find((item) => item.id === fleet.orbiting);
    return planet ? `Orbiting ${planet.name}` : "Orbiting a planet";
  }
  return `In space at ${fleet.x}, ${fleet.y}`;
}

export function waypointTargetLabel(view: PlayerView, waypoint: Waypoint): string {
  const target = waypoint.target;
  if (target.kind === "planet") return view.planets.find((planet) => planet.id === target.id)?.name ?? "Unknown planet";
  if (target.kind === "fleet") {
    const fleet = view.fleets.find((item) => item.id === target.id);
    if (!fleet) return "Unknown fleet";
    return fleet.owned ? fleet.name : "Seen fleet";
  }
  if (target.kind === "space") return `${target.x}, ${target.y}`;
  if (target.kind === "wormhole") return "Wormhole";
  return "Mystery Trader";
}

export function designLabel(designs: ShipDesign[], designId: string): string {
  return designs.find((design) => design.id === designId)?.name ?? "Ship";
}

export function emptyTransportOps(): Record<"ironium" | "boranium" | "germanium" | "colonists" | "fuel", TransportOp> {
  return {
    ironium: { action: "none" },
    boranium: { action: "none" },
    germanium: { action: "none" },
    colonists: { action: "none" },
    fuel: { action: "none" },
  };
}

export function taskFromKind(
  kind: WaypointTask["kind"],
  options: {
    fleetId: string | undefined;
    playerNum: number;
    layYears: number | "indefinite";
    patrolRange: number | "any";
    patrolWarp: number;
    transport: Record<"ironium" | "boranium" | "germanium" | "colonists" | "fuel", TransportOp>;
  },
): WaypointTask {
  if (kind === "transport") return { kind, ops: options.transport };
  if (kind === "merge") return { kind, fleetId: options.fleetId ?? "" };
  if (kind === "layMines") return { kind, years: options.layYears };
  if (kind === "patrol") return { kind, rangeLy: options.patrolRange, warp: options.patrolWarp };
  if (kind === "transferFleet") return { kind, toPlayer: options.playerNum };
  return { kind };
}

export function removeWaypointAt(waypoints: Waypoint[], index: number): Waypoint[] {
  if (index < MIN_WAYPOINT_INDEX || index >= waypoints.length) return waypoints;
  return waypoints.filter((_, row) => row !== index);
}

export function waypointIndexForDelete(waypoints: Waypoint[], selectedIndex: number | null): number | null {
  if (waypoints.length < 2) return null;
  if (selectedIndex != null && selectedIndex >= MIN_WAYPOINT_INDEX && selectedIndex < waypoints.length) return selectedIndex;
  return waypoints.length - 1;
}

export function cargoBarPercent(amount: number, capacity: number | null): number | null {
  if (capacity == null || capacity <= 0) return null;
  return Math.min(CARGO_BAR_PERCENT_MAX, Math.max(0, (amount / capacity) * CARGO_BAR_PERCENT_MAX));
}

export function fleetCapacities(
  tokens: { designId: string; quantity: number }[],
  designs: Pick<DesignSummary, "id" | "spec">[],
): { cargo: number; fuel: number } | null {
  if (designs.length === 0) return null;
  let cargo = 0;
  let fuel = 0;
  let known = false;
  for (const token of tokens) {
    const design = designs.find((item) => item.id === token.designId);
    if (!design) continue;
    known = true;
    cargo += design.spec.cargo * token.quantity;
    fuel += design.spec.fuelCapacity * token.quantity;
  }
  return known ? { cargo, fuel } : null;
}

export function cargoUsed(cargo: { ironium: number; boranium: number; germanium: number; colonists: number }): number {
  return cargo.ironium + cargo.boranium + cargo.germanium + cargo.colonists;
}

export function transferDelta(kind: CargoKind, amount: number, direction: "load" | "unload"): {
  i: number;
  b: number;
  g: number;
  colonists: number;
  fuel: number;
} {
  const signed = direction === "load" ? Math.abs(amount) : -Math.abs(amount);
  return {
    i: kind === "ironium" ? signed : 0,
    b: kind === "boranium" ? signed : 0,
    g: kind === "germanium" ? signed : 0,
    colonists: kind === "colonists" ? signed : 0,
    fuel: kind === "fuel" ? signed : 0,
  };
}

export function legEstimateText(leg: RouteLegEstimate | undefined): string {
  if (!leg) return "";
  const years = `${leg.years} year${leg.years === 1 ? "" : "s"}`;
  const risk = leg.expectedHits > 0 ? `, asteroid risk ${leg.expectedHits.toFixed(2)} hits` : "";
  const shortcut = leg.shortcut ? ", a wormhole is shorter" : "";
  const fuel = leg.fuelOut ? ", fuel runs out" : "";
  return `${leg.distanceLy.toFixed(1)} ly · ${years} · ${leg.fuelMg} mg${risk}${shortcut}${fuel}`;
}

export function routeSummaryText(route: { years: number; fuelMg: number; fuelOut: boolean; legs: unknown[] } | null): string {
  if (!route) return "";
  if (route.legs.length === 0) return "No route yet.";
  return `${route.years} years, ${route.fuelMg} mg fuel${route.fuelOut ? ", fuel runs out" : ""}.`;
}

export function warpLabel(warp: number | "stargate"): string {
  return warp === "stargate" ? "stargate" : String(warp);
}
