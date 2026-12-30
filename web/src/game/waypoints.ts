import type { FleetState, PlayerView, Waypoint, WaypointTarget } from "@jason-stars/contracts";

/** Fleet panel default warp for a new destination. */
export const DEFAULT_FLEET_WARP = 6;

export function fleetHereWaypoint(fleet: Pick<FleetState, "waypoints" | "orbiting" | "x" | "y">): Waypoint {
  if (fleet.waypoints[0]) return fleet.waypoints[0];
  if (fleet.orbiting) return { target: { kind: "planet", id: fleet.orbiting }, warp: 0, task: { kind: "none" } };
  return { target: { kind: "space", x: fleet.x, y: fleet.y }, warp: 0, task: { kind: "none" } };
}

export function appendFleetWaypoint(
  fleet: Pick<FleetState, "waypoints" | "orbiting" | "x" | "y">,
  target: WaypointTarget,
  warp: number,
): Waypoint[] {
  return [
    ...(fleet.waypoints.length > 0 ? fleet.waypoints : [fleetHereWaypoint(fleet)]),
    { target, warp, task: { kind: "none" } },
  ];
}

export function waypointPlace(view: PlayerView, waypoint: Waypoint): { x: number; y: number } | null {
  const target = waypoint.target;
  if (target.kind === "planet") {
    const planet = view.planets.find((item) => item.id === target.id);
    return planet ? { x: planet.x, y: planet.y } : null;
  }
  if (target.kind === "space") return { x: target.x, y: target.y };
  if (target.kind === "fleet") {
    const fleet = view.fleets.find((item) => item.id === target.id);
    return fleet ? { x: fleet.x, y: fleet.y } : null;
  }
  if (target.kind === "wormhole") {
    const pair = view.wormholes.find((item) => item.id === target.id);
    const end = target.end === "b" ? pair?.b : pair?.a;
    return end ? { x: end.x, y: end.y } : null;
  }
  return null;
}

export function fleetWaypointPath(view: PlayerView, fleet: FleetState): { x: number; y: number }[] {
  if (fleet.waypoints.length < 2) return [];
  const points: { x: number; y: number }[] = [];
  for (const waypoint of fleet.waypoints) {
    const point = waypointPlace(view, waypoint);
    if (point) points.push(point);
  }
  return points;
}

export function ownedFleetRoutes(view: PlayerView): { fleetId: string; points: { x: number; y: number }[] }[] {
  return view.fleets
    .filter((fleet): fleet is FleetState & { owned: true } => fleet.owned)
    .map((fleet) => ({ fleetId: fleet.id, points: fleetWaypointPath(view, fleet) }))
    .filter((route) => route.points.length >= 2);
}
