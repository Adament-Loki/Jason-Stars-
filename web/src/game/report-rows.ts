import type { PlayerView, Waypoint } from "@jason-stars/contracts";
import { fleetPlaceLabel, waypointTargetLabel } from "./fleet-info";
import { habitabilityLabel, planetInfo, type PlanetInfo } from "./planet-info";
import { queueLabel } from "./production";

export type PlanetReportTab = "yours" | "others" | "all";

export type PlanetReportSort =
  | "name"
  | "owner"
  | "hab"
  | "population"
  | "ironium"
  | "boranium"
  | "germanium"
  | "mines"
  | "factories"
  | "defenses"
  | "starbase"
  | "queue"
  | "scanAge";

export type FleetReportSort = "name" | "owner" | "location" | "ships" | "destination";

export type PlanetReportRow = {
  id: string;
  name: string;
  owner: string;
  hab: number | null;
  habText: string;
  habGood: boolean;
  population: number | null;
  ironium: string;
  boranium: string;
  germanium: string;
  mines: number | null;
  factories: number | null;
  defenses: number | null;
  starbase: string;
  queue: string;
  scanAge: string;
  scanAgeYears: number;
};

export type FleetReportRow = {
  id: string;
  name: string;
  owner: string;
  location: string;
  ships: number | null;
  destination: string;
};

const UNKNOWN = "—";
const MINERAL_UNKNOWN = "Unknown";

/** Owned planets and planets with intel. Unexplored worlds stay out of the report. */
export function knownPlanetRows(view: PlayerView, tab: PlanetReportTab): PlanetReportRow[] {
  return view.planets
    .filter((planet) => planet.owned || planet.intel)
    .filter((planet) => tab === "all" || (tab === "yours" ? planet.owned : !planet.owned))
    .map((planet) => planetReportRow(view, planet.id))
    .filter((row): row is PlanetReportRow => row !== null);
}

export function planetReportRow(view: PlayerView, planetId: string): PlanetReportRow | null {
  const info = planetInfo(view, planetId);
  if (!info || info.status === "unexplored") return null;
  const hidden = info.status === "contact";
  return {
    id: info.id,
    name: info.name,
    owner: info.status === "owned" ? "You" : info.owner.name,
    hab: hidden ? null : info.hab,
    habText: hidden ? "Not scanned yet" : habitabilityLabel(info.hab, info.immune),
    habGood: info.immune || (info.hab !== null && info.hab >= 0),
    population: hidden ? null : info.population,
    ironium: mineralCell(info, "ironium", hidden),
    boranium: mineralCell(info, "boranium", hidden),
    germanium: mineralCell(info, "germanium", hidden),
    mines: hidden ? null : info.mines,
    factories: hidden ? null : info.factories,
    defenses: hidden ? null : info.defenses,
    starbase: hidden ? UNKNOWN : (info.starbase ?? "None"),
    queue: queueCell(view, info),
    scanAge: scanAgeCell(info),
    scanAgeYears: info.status === "owned" ? 0 : info.ageYears,
  };
}

export function fleetReportRows(view: PlayerView): FleetReportRow[] {
  return view.fleets.map((fleet) => {
    const owner = view.players.find((player) => player.num === fleet.owner);
    if (fleet.owned) {
      const next = fleet.waypoints[1] ?? null;
      return {
        id: fleet.id,
        name: fleet.name,
        owner: "You",
        location: ownedFleetLocation(view, fleet),
        ships: fleet.tokens.reduce((sum, token) => sum + token.quantity, 0),
        destination: next ? knownDestination(view, next) : "None",
      };
    }
    return {
      id: fleet.id,
      name: "Seen fleet",
      owner: owner?.name ?? "Unknown",
      location: seenFleetLocation(view, fleet.x, fleet.y),
      ships: fleet.designs.reduce((sum, design) => sum + design.count, 0),
      destination: "Unknown",
    };
  });
}

export function sortPlanetRows(rows: PlanetReportRow[], key: PlanetReportSort, descending: boolean): PlanetReportRow[] {
  const sorted = [...rows].sort((left, right) => comparePlanet(left, right, key));
  return descending ? sorted.reverse() : sorted;
}

export function sortFleetRows(rows: FleetReportRow[], key: FleetReportSort, descending: boolean): FleetReportRow[] {
  const sorted = [...rows].sort((left, right) => compareFleet(left, right, key));
  return descending ? sorted.reverse() : sorted;
}

export function formatReportNumber(value: number | null): string {
  return value === null ? UNKNOWN : value.toLocaleString();
}

function mineralCell(info: PlanetInfo, mineral: "ironium" | "boranium" | "germanium", hidden: boolean): string {
  if (hidden) return "Not scanned yet";
  const surface = info.surface?.[mineral];
  const conc = info.conc?.[mineral];
  if (surface === undefined || conc === undefined) return MINERAL_UNKNOWN;
  return `${surface.toLocaleString()} kT · ${conc}%`;
}

function queueCell(view: PlayerView, info: PlanetInfo): string {
  if (info.status !== "owned" || !info.queue) return UNKNOWN;
  if (info.queue.length === 0) return "Nothing queued";
  return info.queue.map((item) => queueLabel(item, view.designs.own)).join(", ");
}

function scanAgeCell(info: PlanetInfo): string {
  if (info.status === "owned") return "Current";
  if (info.reportYear === null) return UNKNOWN;
  if (info.ageYears === 0) return `Scanned in ${info.reportYear}`;
  return `${info.ageYears} year${info.ageYears === 1 ? "" : "s"} ago`;
}

function comparePlanet(left: PlanetReportRow, right: PlanetReportRow, key: PlanetReportSort): number {
  if (key === "name") return left.name.localeCompare(right.name);
  if (key === "owner") return left.owner.localeCompare(right.owner);
  if (key === "hab") return compareNullable(left.hab, right.hab);
  if (key === "population") return compareNullable(left.population, right.population);
  if (key === "ironium") return left.ironium.localeCompare(right.ironium);
  if (key === "boranium") return left.boranium.localeCompare(right.boranium);
  if (key === "germanium") return left.germanium.localeCompare(right.germanium);
  if (key === "mines") return compareNullable(left.mines, right.mines);
  if (key === "factories") return compareNullable(left.factories, right.factories);
  if (key === "defenses") return compareNullable(left.defenses, right.defenses);
  if (key === "starbase") return left.starbase.localeCompare(right.starbase);
  if (key === "queue") return left.queue.localeCompare(right.queue);
  return left.scanAgeYears - right.scanAgeYears || left.name.localeCompare(right.name);
}

function compareFleet(left: FleetReportRow, right: FleetReportRow, key: FleetReportSort): number {
  if (key === "name") return left.name.localeCompare(right.name);
  if (key === "owner") return left.owner.localeCompare(right.owner);
  if (key === "location") return left.location.localeCompare(right.location);
  if (key === "ships") return compareNullable(left.ships, right.ships);
  return left.destination.localeCompare(right.destination);
}

function knownPlanetName(view: PlayerView, planetId: string): string | null {
  const planet = view.planets.find((item) => item.id === planetId);
  if (!planet) return null;
  if (planet.owned || planet.intel) return planet.name;
  return null;
}

function ownedFleetLocation(view: PlayerView, fleet: { orbiting: string | null; x: number; y: number }): string {
  if (!fleet.orbiting) return fleetPlaceLabel(view, fleet);
  const name = knownPlanetName(view, fleet.orbiting);
  return name ? `Orbiting ${name}` : "Orbiting a planet";
}

function seenFleetLocation(view: PlayerView, x: number, y: number): string {
  const planet = view.planets.find((item) => item.x === x && item.y === y && (item.owned || item.intel));
  return planet ? `At ${planet.name}` : `In space at ${x}, ${y}`;
}

function knownDestination(view: PlayerView, waypoint: Waypoint): string {
  if (waypoint.target.kind !== "planet") return waypointTargetLabel(view, waypoint);
  return knownPlanetName(view, waypoint.target.id) ?? "Unknown planet";
}

function compareNullable(left: number | null, right: number | null): number {
  if (left === null && right === null) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  return left - right;
}
