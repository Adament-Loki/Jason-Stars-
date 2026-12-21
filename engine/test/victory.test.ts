import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  buildInitialDiplomacy,
  defaultGameSettings,
  personaFor,
  type GameState,
  type Seat,
  type TurnOrders,
  type VictoryConditions,
} from "@jason-stars/contracts";
import { createUniverse } from "../src/index.js";
import { createGame, generateTurn, loadBundle } from "../src/game/index.js";
import { checkVictory } from "../src/game/steps/victory.js";
import type { TurnContext } from "../src/game/context.js";
import { defaultRace, raceToJson } from "../src/race/race.js";
import { racePublicSummary } from "../src/race/rules.js";
import type { BattlePlan } from "@jason-stars/contracts";
import type { LibraryFile } from "../src/research/library.js";
import { readFileSync, readdirSync, statSync } from "node:fs";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../tech-tree/scale42");

describe("victory", () => {
  const bundle = loadRules();

  it("waits for the minimum years", () => {
    const state = ready(bundle, only({ exceedScore: 10 }));
    state.year = 2449;
    score(state, 1, 20);
    judge(state, bundle);
    assert.equal(state.status, "active");
    state.year = 2450;
    judge(state, bundle);
    assert.equal(state.status, "finished");
    assert.deepEqual(state.winners, [1]);
  });

  it("awards each enabled condition", () => {
    const planets = ready(bundle, only({ ownPlanetsPct: 60 }));
    for (const planet of planets.planets) planet.owner = 1;
    judge(planets, bundle);
    assert.deepEqual(planets.winners, [1]);

    const tech = ready(bundle, only({ attainTech: { level: 35, fields: 4 } }));
    const levels = tech.players[0]!.research.level;
    levels.energy = 35;
    levels.weapons = 35;
    levels.propulsion = 35;
    levels.construction = 35;
    judge(tech, bundle);
    assert.deepEqual(tech.winners, [1]);

    const scoreWin = ready(bundle, only({ exceedScore: 50 }));
    score(scoreWin, 1, 50);
    judge(scoreWin, bundle);
    assert.deepEqual(scoreWin.winners, [1]);

    const second = ready(bundle, only({ exceedSecondPlacePct: 100 }));
    score(second, 1, 80);
    score(second, 2, 40);
    judge(second, bundle);
    assert.deepEqual(second.winners, [1]);

    const production = ready(bundle, only({ productionCapacityK: 2 }));
    production.players[0]!.stats.resources = 2000;
    judge(production, bundle);
    assert.deepEqual(production.winners, [1]);

    const capitals = ready(bundle, only({ capitalShips: 3 }));
    capitals.players[0]!.stats.ships.capitals = 3;
    judge(capitals, bundle);
    assert.deepEqual(capitals.winners, [1]);

    const years = ready(bundle, only({ highestScoreAfterYears: 50 }));
    score(years, 1, 30);
    score(years, 2, 10);
    judge(years, bundle);
    assert.deepEqual(years.winners, [1]);
  });

  it("requires every needed criterion", () => {
    const state = ready(bundle, {
      enabled: { exceedScore: 50, capitalShips: 3 },
      criteriaRequired: 2,
      minYears: 50,
      lastPlayerStanding: true,
    });
    score(state, 1, 50);
    judge(state, bundle);
    assert.equal(state.status, "active");
    state.players[0]!.stats.ships.capitals = 3;
    judge(state, bundle);
    assert.deepEqual(state.winners, [1]);
  });

  it("lets the last team standing win", () => {
    const state = ready(bundle, only({}));
    state.year = 2449;
    state.players[1]!.status = "dead";
    judge(state, bundle);
    assert.equal(state.status, "active");
    state.year = 2450;
    judge(state, bundle);
    assert.equal(state.status, "finished");
    assert.deepEqual(state.winners, [1]);
  });

  it("shares a seat victory with teammates and ignores allies", () => {
    const team = ready(bundle, only({ exceedScore: 40 }), [
      seat(1, null, "A"),
      seat(2, null, "A"),
      seat(3, "1", null),
    ]);
    score(team, 1, 40);
    judge(team, bundle);
    assert.deepEqual(team.winners, [1, 2]);

    const allies = ready(bundle, only({ exceedScore: 40 }), [
      seat(1, "1", null),
      seat(2, "1", null),
    ]);
    score(allies, 1, 40);
    judge(allies, bundle);
    assert.deepEqual(allies.winners, [1]);
  });

  it("does not treat a teammate as second place", () => {
    const state = ready(bundle, only({ exceedSecondPlacePct: 100 }), [
      seat(1, null, "A"),
      seat(2, null, "A"),
      seat(3, null, null),
    ]);
    score(state, 1, 30);
    score(state, 2, 30);
    score(state, 3, 40);
    judge(state, bundle);
    assert.equal(state.status, "active");
    score(state, 3, 20);
    judge(state, bundle);
    assert.deepEqual(state.winners, [1, 2]);
  });

  it("marks a resigning seat resigned", () => {
    const state = start(bundle, [seat(1, null, null), seat(2, null, null)]);
    const result = generateTurn(state, { 1: orders(state, 1, [{ op: "resign", confirm: true }]), 2: orders(state, 2, []) }, bundle);
    assert.equal(result.state.players.find((player) => player.num === 1)?.status, "resigned");
    assert.equal(result.events.some((event) => event.type === "playerResigned"), true);
  });

  it("does not finish a normal opening turn", () => {
    const state = start(bundle, [seat(1, null, null), seat(2, null, null)]);
    const result = generateTurn(state, both(state), bundle);
    assert.equal(result.state.status, "active");
    assert.deepEqual(result.state.winners, []);
  });
});

function judge(state: GameState, bundle: ReturnType<typeof loadRules>): void {
  const ctx: TurnContext = {
    state,
    rules: bundle,
    events: [],
    researchPool: new Map(),
    messages: [],
    specs: new Map(),
    drops: [],
  };
  checkVictory(ctx);
}

function ready(bundle: ReturnType<typeof loadRules>, victory: VictoryConditions, seats = [seat(1, null, null), seat(2, null, null)]): GameState {
  const state = start(bundle, seats, victory);
  state.year = 2450;
  return state;
}

function only(enabled: VictoryConditions["enabled"]): VictoryConditions {
  return { enabled, criteriaRequired: 1, minYears: 50, lastPlayerStanding: true };
}

function score(state: GameState, num: number, value: number): void {
  const player = state.players.find((item) => item.num === num);
  if (player) player.stats.score = value;
}

function start(bundle: ReturnType<typeof loadRules>, seats: Seat[], victory?: VictoryConditions): GameState {
  const settings = { ...defaultGameSettings(bundle.gameConfig), name: "Victory", seed: 3, maxPlayers: seats.length, victory: victory ?? defaultGameSettings(bundle.gameConfig).victory };
  const universe = createUniverse({ size: "small", seed: 3, players: seats.length }).toDocument();
  return createGame({
    settings,
    seats,
    initialDiplomacy: buildInitialDiplomacy(settings, seats),
    universe,
    rules: bundle,
  });
}

function seat(num: number, alliance: string | null, team: string | null): Seat {
  const race = defaultRace();
  const summary = racePublicSummary(race);
  return {
    num,
    kind: num === 1 ? "human" : "ai",
    ai: num === 1 ? null : { persona: personaFor("balanced") },
    raceSnapshot: raceToJson(race) as unknown as Seat["raceSnapshot"],
    raceMeta: { ...summary },
    raceSource: { kind: "builtin", prt: race.prt },
    team,
    alliance,
    color: "#88aaff",
  };
}

function both(state: GameState): Record<number, TurnOrders> {
  return { 1: orders(state, 1, []), 2: orders(state, 2, []) };
}

function orders(state: GameState, playerNum: number, ops: TurnOrders["ops"]): TurnOrders {
  return {
    schema: "turnOrders",
    schemaVersion: 1,
    gameId: "victory",
    year: state.year,
    playerNum,
    expectedStateVersion: state.stateVersion,
    ops,
    submitted: true,
  };
}

function loadRules() {
  const libraryFiles: LibraryFile[] = [];
  walk(root, libraryFiles);
  const battleConfig = JSON.parse(readFileSync(join(root, "battle.config.json"), "utf8")) as unknown;
  const gameConfig = JSON.parse(readFileSync(join(root, "game.config.json"), "utf8")) as unknown;
  const planTemplates = readdirSync(join(root, "../../engine/src/battle/plan-templates"))
    .filter((name) => name.endsWith(".json"))
    .map((name) => JSON.parse(readFileSync(join(root, "../../engine/src/battle/plan-templates", name), "utf8")) as BattlePlan);
  const loaded = loadBundle({ libraryFiles, battleConfig, gameConfig, planTemplates });
  if (!loaded.ok) throw new Error(loaded.problems.join("\n"));
  return loaded.bundle;
}

function walk(directory: string, files: LibraryFile[]): void {
  for (const name of readdirSync(directory)) {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) walk(path, files);
    else if (name.endsWith(".json") && name !== "battle.config.json" && name !== "game.config.json") {
      files.push({ relativePath: path.slice(root.length + 1), document: JSON.parse(readFileSync(path, "utf8")) as unknown });
    }
  }
}
