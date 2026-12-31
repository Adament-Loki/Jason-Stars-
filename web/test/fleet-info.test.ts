import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PlayerView, Waypoint } from "@jason-stars/contracts";
import {
  cargoBarPercent,
  designLabel,
  fleetPlaceLabel,
  legEstimateText,
  removeWaypointAt,
  taskLabel,
  transferDelta,
  waypointIndexForDelete,
  waypointTargetLabel,
} from "../src/game/fleet-info.ts";

const view = {
  planets: [{ id: "planet-460", name: "Bathdas" }],
  fleets: [
    { id: "fleet-1", name: "Scout", owned: true },
    { id: "fleet-2", name: "Raider", owned: false },
  ],
} as unknown as PlayerView;

describe("fleet labels", () => {
  it("uses planet names, friendly tasks, and the selected waypoint", () => {
    const planet: Waypoint = { target: { kind: "planet", id: "planet-460" }, warp: 6, task: { kind: "remoteMine" } };
    const seen: Waypoint = { target: { kind: "fleet", id: "fleet-2" }, warp: 4, task: { kind: "layMines", years: 1 } };
    assert.equal(waypointTargetLabel(view, planet), "Bathdas");
    assert.equal(waypointTargetLabel(view, seen), "Seen fleet");
    assert.equal(taskLabel(planet.task), "Remote mining");
    assert.equal(taskLabel(seen.task), "Lay mines");
    assert.equal(fleetPlaceLabel(view, { orbiting: "planet-460", x: 1, y: 2 }), "Orbiting Bathdas");
    assert.equal(designLabel([{ id: "scout", name: "Scout" } as never], "missing"), "Ship");
    assert.equal(cargoBarPercent(50, 100), 50);
    assert.equal(cargoBarPercent(10, null), null);
    assert.deepEqual(transferDelta("colonists", 3, "load"), { i: 0, b: 0, g: 0, colonists: 3, fuel: 0 });
    assert.match(legEstimateText({ distanceLy: 12.4, warp: 6, years: 2, fuelMg: 8, fuelOut: false, expectedHits: 0, shortcut: null }), /12\.4 ly · 2 years/);

    const waypoints: Waypoint[] = [
      { target: { kind: "planet", id: "planet-460" }, warp: 0, task: { kind: "none" } },
      { target: { kind: "space", x: 10, y: 20 }, warp: 6, task: { kind: "none" } },
      { target: { kind: "planet", id: "planet-460" }, warp: 5, task: { kind: "none" } },
    ];
    assert.equal(waypointIndexForDelete(waypoints, 1), 1);
    assert.equal(waypointIndexForDelete(waypoints, 0), 2);
    assert.equal(waypointIndexForDelete(waypoints, null), 2);
    assert.equal(removeWaypointAt(waypoints, 1).length, 2);
    assert.equal(removeWaypointAt(waypoints, 0).length, 3);
  });
});
