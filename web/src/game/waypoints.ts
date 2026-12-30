import type { FleetState, PlayerView, Waypoint } from "@jason-stars/contracts";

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
