import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { GameEvent, PlayerView } from "@jason-stars/contracts";
import { EMITTED_MESSAGE_TYPES, messageText } from "../src/game/message-text.ts";

describe("messageText", () => {
  it("turns every emitted type into a sentence without the raw identifier", () => {
    const view = sampleView();
    for (const type of EMITTED_MESSAGE_TYPES) {
      const text = messageText(eventOf(type), view);
      assert.notEqual(text, type);
      if (/[a-z]{2,}[A-Z]/.test(type)) assert.equal(text.includes(type), false, type);
      assert.equal(/[a-z]{2,}[A-Z]/.test(text), false, `${type}: ${text}`);
      assert.equal(text.includes("planet-"), false, type);
      assert.equal(text.includes("fleet-"), false, type);
      assert.ok(text.length > 0, type);
    }
  });

  it("names the fleet and planet on arrival", () => {
    const text = messageText({
      seq: 1,
      year: 2401,
      type: "fleetArrived",
      audience: [1],
      payload: { fleetId: "fleet-1", x: 10, y: 20 },
    }, sampleView());
    assert.equal(text, "Scout arrived at Home.");
  });

  it("keeps an existing friendly sentence", () => {
    const text = messageText({
      seq: 2,
      year: 2401,
      type: "hazardDetected",
      audience: [1],
      payload: { text: "Scanners at Home detect an asteroid field." },
    }, sampleView());
    assert.equal(text, "Scanners at Home detect an asteroid field.");
  });

  it("does not name an unexplored planet", () => {
    const view = sampleView();
    view.planets.push({ id: "far", name: "Far", x: 900, y: 900, owned: false, intel: null } as PlayerView["planets"][number]);
    const text = messageText({
      seq: 3,
      year: 2401,
      type: "fleetArrived",
      audience: [1],
      payload: { fleetId: "missing", x: 900, y: 900 },
    }, view);
    assert.equal(text.includes("Far"), false);
    assert.equal(text, "A fleet arrived at 900, 900.");
  });
});

function eventOf(type: string): GameEvent {
  return {
    seq: 1,
    year: 2401,
    type,
    audience: [1],
    payload: {
      fleetId: "fleet-1",
      targetFleetId: "fleet-1",
      planetId: "home",
      destPlanetId: "bumgu",
      locationId: "home",
      playerNum: 2,
      attacker: 2,
      from: 2,
      designId: "d1",
      field: "energy",
      axis: "grav",
      winners: [1],
      x: 10,
      y: 20,
    },
  };
}

function sampleView(): PlayerView {
  return {
    year: 2403,
    me: { num: 1 },
    players: [
      { num: 1, name: "Human", raceName: "Human", color: "#4ea1ff", status: "active", score: 0 },
      { num: 2, name: "Rival", raceName: "Rival", color: "#ff8844", status: "active", score: 0 },
    ],
    planets: [
      { id: "home", name: "Home", x: 10, y: 20, owned: true },
      { id: "bumgu", name: "Bumgu", x: 40, y: 50, owned: false, intel: { env: {} } },
    ],
    fleets: [
      { id: "fleet-1", owner: 1, name: "Scout", owned: true, orbiting: "home", x: 10, y: 20 },
    ],
    designs: { own: [{ id: "d1", name: "Scout hull" }], intel: [] },
  } as unknown as PlayerView;
}
