import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fleetRadius, planetRadius } from "../src/map-zoom.ts";

describe("map marker zoom size", () => {
  it("grows markers when zooming in from Fit and from a tight opening view", () => {
    const fit = planetRadius(1, 1);
    const afterFitZoom = planetRadius(1.25, 1);
    const opening = planetRadius(10, 1);
    const afterOpeningZoom = planetRadius(12.5, 1);
    const maxZoom = planetRadius(48, 1);

    assert.ok(afterFitZoom > fit);
    assert.ok(afterOpeningZoom > opening);
    assert.ok(opening < 5.2);
    assert.ok(maxZoom < 6.5);
    assert.ok(maxZoom > opening);
    assert.equal(fleetRadius(1, 1), fit + 1.6);
  });

  it("shrinks markers back toward the fitted size when zooming out", () => {
    assert.ok(planetRadius(1, 1) < planetRadius(4, 1));
    assert.ok(planetRadius(2, 1) < planetRadius(4, 1));
  });
});
