import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildInitialDiplomacy,
  defaultGameSettings,
  personaFor,
  type Seat,
} from "@jason-stars/contracts";
import { createUniverse } from "@jason-stars/engine";
import { defaultRace, racePublicSummary, raceToJson } from "@jason-stars/engine/race";
import { createGame, projectView } from "@jason-stars/engine/game";
import { playTurn, readMemory } from "../src/index.js";
import { chooseRoute } from "../src/policies/route.js";
import { planDiplomacy } from "../src/planners/diplomacy.js";
import { planEvents } from "../src/planners/events.js";
import { buildWorld } from "../src/state/world.js";
import { buildPlan } from "../src/strategy/persona.js";
import type { TurnDraft } from "../src/types.js";
import { loadSoakConfig, loadSoakRules } from "./soak/rules.js";

const rules = loadSoakRules();
const config = loadSoakConfig();

describe("ai full", () => {
  it("slows and detours around a known asteroid field", () => {
    const slow = chooseRoute({
      from: { x: 0, y: 0 },
      to: { x: 80, y: 0 },
      edge: 400,
      requestedWarp: 6,
      role: "war",
      riskWeight: 1.2,
      hazards: [{ id: "h1", kind: "asteroidField", x: 40, y: 0, radius: 20, firstSeenYear: 2400, lastSeenYear: 2400, stale: false }],
      stops: [],
      wormholes: [],
    });
    assert.equal(slow.warp, 4);
    const detour = chooseRoute({
      from: { x: 0, y: 0 },
      to: { x: 100, y: 0 },
      edge: 400,
      requestedWarp: 6,
      role: "colony",
      riskWeight: 1,
      hazards: [{ id: "h1", kind: "asteroidField", x: 50, y: 0, radius: 10, firstSeenYear: 2400, lastSeenYear: 2400, stale: false }],
      stops: [{ id: "mid", x: 50, y: 22 }],
      wormholes: [],
    });
    assert.equal(detour.via?.id, "mid");
  });

  it("does not take a detour longer than a quarter of the trip", () => {
    const choice = chooseRoute({
      from: { x: 0, y: 0 },
      to: { x: 40, y: 0 },
      edge: 400,
      requestedWarp: 6,
      role: "colony",
      riskWeight: 1,
      hazards: [{ id: "h1", kind: "asteroidField", x: 20, y: 0, radius: 8, firstSeenYear: 2400, lastSeenYear: 2400, stale: false }],
      stops: [{ id: "far", x: 20, y: 80 }],
      wormholes: [],
    });
    assert.equal(choice.via, null);
  });

  it("never attacks a teammate and keeps an alliance unless the persona is militarist", () => {
    const game = openGame({ team: true, alliance: true });
    const view = projectView(game.state, 1, rules, { gameId: "ai-full", includeDerived: true });
    const world = buildWorld(view, rules, game.state.size);
    const balanced: TurnDraft = { ops: [], claimed: new Set<string>(), jobs: {}, traces: [] };
    planDiplomacy(world, buildPlan(personaFor("balanced"), 1, 1, []), balanced);
    assert.equal(balanced.ops.some((op) => op.op === "setRelation" && op.playerNum === 2), false);
    assert.equal(balanced.ops.some((op) => op.op === "setRelation" && op.playerNum === 3 && op.relation === "enemy"), false);
    const war: TurnDraft = { ops: [], claimed: new Set<string>(), jobs: {}, traces: [] };
    planDiplomacy(world, buildPlan(personaFor("militarist"), 1, 1, []), war);
    assert.equal(war.ops.some((op) => op.op === "setRelation" && op.playerNum === 2), false);
    assert.equal(war.ops.some((op) => op.op === "setRelation" && op.playerNum === 3 && op.relation === "enemy"), true);
  });

  it("delays ships after an asteroid warning and records a trace", () => {
    const game = openGame({ team: false, alliance: false });
    const view = projectView(game.state, 1, rules, { gameId: "ai-full", includeDerived: true });
    const home = view.planets.find((planet) => planet.owned);
    assert.ok(home && home.owned);
    view.messages = [{ seq: 1, year: view.year, type: "asteroidWarning", audience: [1], payload: { planetId: home.id } }];
    const world = buildWorld(view, rules, game.state.size);
    const draft: TurnDraft = {
      ops: [{ op: "setQueue", planetId: home.id, items: [{ kind: "ship", designId: view.designs.own[0]?.id ?? "d", quantity: 1 }, { kind: "mines", quantity: 4 }] }],
      claimed: new Set<string>(),
      jobs: {},
      traces: [],
    };
    planEvents(world, buildPlan(personaFor("balanced"), 1, 1, []), draft);
    const queue = draft.ops.find((op) => op.op === "setQueue");
    assert.ok(queue && queue.op === "setQueue");
    assert.equal(queue.items[0]?.kind, "mines");
    assert.equal(draft.claimed.has(`warn:${home.id}`), true);
    assert.equal(draft.traces.some((line) => line.includes("asteroid warning")), true);
  });

  it("plays a turn with battle plans and no rejected shape", () => {
    const game = openGame({ team: false, alliance: false });
    const view = projectView(game.state, 1, rules, { gameId: "ai-full", includeDerived: true });
    const played = playTurn({
      view,
      messages: view.messages,
      memory: readMemory({}),
      persona: personaFor("balanced"),
      gameSeed: game.state.gameSeed,
      size: game.state.size,
      rules,
    });
    assert.equal(played.orders.ops.some((op) => op.op === "createBattlePlan"), true);
    assert.equal(Array.isArray(played.traces), true);
  });
});

function openGame(options: { team: boolean; alliance: boolean }) {
  const settings = { ...defaultGameSettings(config, "small"), seed: 7, maxPlayers: 3, computerAlliances: false };
  const seats = [1, 2, 3].map((num) => seat(num, options));
  const universe = createUniverse({ size: "small", seed: 7, players: 3, events: settings.randomEvents }).toDocument();
  const state = createGame({
    settings,
    seats,
    initialDiplomacy: buildInitialDiplomacy(settings, seats),
    universe,
    rules,
  });
  return { state };
}

function seat(num: number, options: { team: boolean; alliance: boolean }): Seat {
  const race = defaultRace("JoAT");
  const summary = racePublicSummary(race);
  return {
    num,
    kind: "ai",
    ai: { persona: personaFor(num === 1 ? "balanced" : "militarist") },
    raceSnapshot: raceToJson(race) as unknown as Seat["raceSnapshot"],
    raceMeta: {
      name: summary.name,
      plural: summary.plural,
      portrait: summary.portrait,
      sigil: summary.sigil,
      handicapPoints: summary.handicapPoints,
      prt: summary.prt,
    },
    raceSource: { kind: "builtin", prt: race.prt },
    team: options.team && num <= 2 ? "A" : null,
    alliance: options.alliance && num !== 2 ? "1" : null,
    color: "#88aaff",
  };
}
