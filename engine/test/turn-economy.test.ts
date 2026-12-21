import assert from "node:assert/strict";
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  buildInitialDiplomacy,
  defaultGameSettings,
  personaFor,
  type GameState,
  type Seat,
  type TurnOrders,
} from "@jason-stars/contracts";
import { createUniverse } from "../src/index.js";
import { canonicalJson } from "../src/battle/seed.js";
import { sha256Hex } from "../src/design/sha256.js";
import { allSeatsIn, createGame, generateTurn, loadBundle, NOOP_STEPS, TURN_STEPS } from "../src/game/index.js";
import { writeViews } from "./golden-views.js";
import { defaultRace, raceToJson } from "../src/race/race.js";
import { racePublicSummary } from "../src/race/rules.js";
import type { BattlePlan } from "@jason-stars/contracts";
import type { LibraryFile } from "../src/research/library.js";
import type { PrtId } from "../src/race/data.js";
import { maxPopulation, populationModifiers } from "../src/race/growth.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../tech-tree/scale42");
const goldenRoot = join(dirname(fileURLToPath(import.meta.url)), "golden/turns");

describe("turn economy", () => {
  const bundle = loadRules();

  it("runs every spec step and names the steps that are still no-ops", () => {
    assert.equal(TURN_STEPS.length, 35);
    assert.equal(TURN_STEPS[0], "applyOrders");
    assert.equal(TURN_STEPS[14], "planetMine");
    assert.equal(TURN_STEPS[15], "planetProduction");
    assert.equal(TURN_STEPS[16], "playerResearch");
    assert.equal(TURN_STEPS[17], "planetGrow");
    assert.equal(TURN_STEPS[33], "calculateScores");
    assert.equal(TURN_STEPS[34], "finish");
    assert.equal((NOOP_STEPS as readonly string[]).includes("fleetMove"), false);
    assert.equal((NOOP_STEPS as readonly string[]).includes("fleetBattle"), false);
    assert.equal((NOOP_STEPS as readonly string[]).includes("fleetBomb"), false);
    assert.equal((NOOP_STEPS as readonly string[]).includes("checkVictory"), false);
    assert.equal((NOOP_STEPS as readonly string[]).includes("planetMine"), false);
    assert.equal((NOOP_STEPS as readonly string[]).includes("packetMove"), false);
    assert.equal((NOOP_STEPS as readonly string[]).includes("randomEvents"), false);
    assert.equal((NOOP_STEPS as readonly string[]).includes("mysteryTraderMeet"), false);
  });

  it("waits until every seat has submitted", () => {
    const seats = [{ num: 1 }, { num: 2 }];
    assert.equal(allSeatsIn(seats, [orders(1, true), orders(2, false)]), false);
    assert.equal(allSeatsIn(seats, [orders(1, true), orders(2, true)]), true);
  });

  it("mines a homeworld and grows population on the first turn", () => {
    const state = start(bundle, [seat(1, "JoAT"), seat(2, "IL")]);
    const home = state.planets.find((planet) => planet.owner === 1 && planet.homeworld);
    assert.ok(home);
    const beforePop = home.population;
    const beforeSurface = home.surface.ironium;
    const result = generateTurn(state, both(state), bundle);
    const after = result.state.planets.find((planet) => planet.id === home.id);
    assert.ok(after);
    assert.equal(result.state.year, 2401);
    assert.equal(result.state.stateVersion, 1);
    assert.ok(after.surface.ironium > beforeSurface);
    assert.ok(after.population > beforePop);
    assert.ok((result.state.players[0]?.stats.score ?? 0) > 0);
  });

  it("caps Hyper Expansion growth at three fifths of the planet", () => {
    const state = start(bundle, [seat(1, "HE"), seat(2, "IL")]);
    const home = state.planets.find((planet) => planet.owner === 1 && planet.homeworld);
    assert.ok(home);
    const race = defaultRace("HE");
    const factors = populationModifiers(race);
    const cap = maxPopulation(100, factors.maxPopNum, factors.maxPopDen);
    home.population = cap;
    const result = generateTurn(state, both(state), bundle);
    const after = result.state.planets.find((planet) => planet.id === home.id);
    assert.ok(after);
    assert.ok(after.population <= cap);
  });

  it("rejects an order for someone else's planet and skips it at generation", () => {
    const state = start(bundle, [seat(1, "JoAT"), seat(2, "IL")]);
    const enemy = state.planets.find((planet) => planet.owner === 2);
    assert.ok(enemy);
    const bad = orders(1, true, [{ op: "setLeftoverToResearch", planetId: enemy.id, value: true }]);
    const result = generateTurn(state, { 1: bad, 2: orders(2, true) }, bundle);
    assert.equal(result.events.some((event) => event.type === "orderSkipped"), true);
    const still = result.state.planets.find((planet) => planet.id === enemy.id);
    assert.equal(still?.leftoverToResearch, false);
  });

  it("matches the turn goldens and stays deterministic", () => {
    mkdirSync(goldenRoot, { recursive: true });
    for (const scenario of scenarios(bundle)) {
      const first = generateTurn(scenario.state, scenario.orders, bundle);
      for (let run = 0; run < 3; run += 1) {
        const again = generateTurn(scenario.state, scenario.orders, bundle);
        assert.equal(canonicalJson(again), canonicalJson(first));
      }
      const shuffled = structuredClone(scenario.state);
      shuffled.planets.reverse();
      shuffled.players.reverse();
      shuffled.fleets.reverse();
      const mixed = generateTurn(shuffled, scenario.orders, bundle);
      assert.equal(canonicalJson(mixed.state), canonicalJson(first.state));
      const dir = join(goldenRoot, scenario.name);
      mkdirSync(dir, { recursive: true });
      writeOrCheck(join(dir, "state.json"), scenario.state);
      writeOrCheck(join(dir, "orders.json"), scenario.orders);
      writeOrCheck(join(dir, "expected-state.json"), first.state);
      writeOrCheck(join(dir, "expected-events.json"), first.events);
      writeViews(dir, first.state, first.events, bundle, writeOrCheck);
    }
  });

  it("replays a stored order set to the same hash", () => {
    const state = start(bundle, [seat(1, "JoAT"), seat(2, "HE")]);
    const turnOrders = both(state);
    const once = generateTurn(state, turnOrders, bundle);
    const twice = generateTurn(state, turnOrders, bundle);
    assert.equal(hashOf(once.state), hashOf(twice.state));
  });

  it("runs a 50-year economy game", () => {
    let state = start(bundle, [seat(1, "JoAT"), seat(2, "HE")]);
    for (let year = 0; year < 50; year += 1) {
      const turnOrders: Record<number, TurnOrders> = {};
      for (const player of state.players) {
        const ops = state.planets
          .filter((planet) => planet.owner === player.num)
          .map((planet) => ({ op: "setQueue" as const, planetId: planet.id, items: [{ kind: "autoFactories" as const, quantity: 10 }, { kind: "autoMines" as const, quantity: 10 }] }));
        turnOrders[player.num] = orders(player.num, true, ops, state.year);
      }
      state = generateTurn(state, turnOrders, bundle).state;
      for (const planet of state.planets) {
        assert.equal(Number.isFinite(planet.population), true);
        assert.ok(planet.population >= 0);
        assert.ok(planet.conc.ironium >= 1);
      }
    }
    assert.equal(state.year, 2450);
    assert.ok(state.players.every((player) => player.status === "active"));
    assert.ok(state.planets.some((planet) => planet.owner === 1 && planet.factories > 10));
  });
});

function scenarios(bundle: ReturnType<typeof loadRules>): { name: string; state: GameState; orders: Record<number, TurnOrders> }[] {
  const first = start(bundle, [seat(1, "JoAT"), seat(2, "IL")]);
  const production = start(bundle, [seat(1, "JoAT"), seat(2, "IL")]);
  const home = production.planets.find((planet) => planet.owner === 1 && planet.homeworld);
  if (home) {
    home.surface = { ironium: 2, boranium: 2, germanium: 2 };
    home.factories = 0;
    home.queue = [{ kind: "factories", quantity: 4 }, { kind: "autoMines", quantity: 20 }];
  }
  const research = start(bundle, [seat(1, "JoAT", true), seat(2, "IL")]);
  const researcher = research.players[0];
  if (researcher) {
    researcher.research.progress.energy = 100000;
    researcher.research.budgetPct = 100;
  }
  const hyper = start(bundle, [seat(1, "HE"), seat(2, "IL")]);
  const heHome = hyper.planets.find((planet) => planet.owner === 1 && planet.homeworld);
  if (heHome) heHome.population = 500000;
  const alternate = start(bundle, [seat(1, "AR"), seat(2, "IL")]);
  return [
    { name: "first-turn", state: first, orders: both(first) },
    { name: "production-partial", state: production, orders: both(production) },
    { name: "research-gr", state: research, orders: both(research) },
    { name: "he-growth", state: hyper, orders: both(hyper) },
    { name: "ar-economy", state: alternate, orders: both(alternate) },
  ];
}

function both(state: GameState): Record<number, TurnOrders> {
  const out: Record<number, TurnOrders> = {};
  for (const player of state.players) out[player.num] = orders(player.num, true, [], state.year);
  return out;
}

function orders(playerNum: number, submitted: boolean, ops: TurnOrders["ops"] = [], year = 2400): TurnOrders {
  return {
    schema: "turnOrders",
    schemaVersion: 1,
    gameId: "g1",
    year,
    playerNum,
    expectedStateVersion: 0,
    ops,
    submitted,
  };
}

function writeOrCheck(path: string, value: unknown): void {
  const text = `${JSON.stringify(value, null, 2)}\n`;
  if (process.env.UPDATE_GOLDEN === "1") writeFileSync(path, text);
  assert.equal(readFileSync(path, "utf8"), text, path);
}

function hashOf(state: GameState): string {
  return sha256Hex(new TextEncoder().encode(canonicalJson(state)));
}

function start(bundle: ReturnType<typeof loadRules>, seats: Seat[]): GameState {
  const settings = { ...defaultGameSettings(bundle.gameConfig), name: "Turn", seed: 1, maxPlayers: seats.length };
  const universe = createUniverse({ size: "small", seed: 1, players: seats.length }).toDocument();
  return createGame({
    settings,
    seats,
    initialDiplomacy: buildInitialDiplomacy(settings, seats),
    universe,
    rules: bundle,
  });
}

function seat(num: number, prt: PrtId, generalized = false): Seat {
  const race = defaultRace(prt);
  race.name = `${prt} ${num}`;
  if (generalized && !race.lrts.includes("GeneralizedResearch")) race.lrts = [...race.lrts, "GeneralizedResearch"];
  const summary = racePublicSummary(race);
  return {
    num,
    kind: num === 1 ? "human" : "ai",
    ai: num === 1 ? null : { persona: personaFor("balanced") },
    raceSnapshot: raceToJson(race) as unknown as Seat["raceSnapshot"],
    raceMeta: { ...summary },
    raceSource: { kind: "builtin", prt },
    team: null,
    alliance: null,
    color: "#88aaff",
  };
}

function loadRules() {
  const loaded = loadBundle({
    libraryFiles: readSeed(),
    battleConfig: JSON.parse(readFileSync(join(root, "battle.config.json"), "utf8")) as unknown,
    gameConfig: JSON.parse(readFileSync(join(root, "game.config.json"), "utf8")) as unknown,
    planTemplates: readPlans(),
  });
  if (!loaded.ok) throw new Error(loaded.problems.join("\n"));
  return loaded.bundle;
}

function readPlans(): BattlePlan[] {
  const dir = join(dirname(fileURLToPath(import.meta.url)), "../src/battle/plan-templates");
  return readdirSync(dir).filter((name) => name.endsWith(".json")).sort().map((name) => JSON.parse(readFileSync(join(dir, name), "utf8")) as BattlePlan);
}

function readSeed(): LibraryFile[] {
  const paths = [
    ...walk(join(root, "components")),
    ...walk(join(root, "hulls")),
    join(root, "slot-types.json"),
    join(root, "research-costs.json"),
    join(root, "research.config.json"),
    join(root, "design.config.json"),
    join(root, "trait-map.json"),
    join(root, "schema/component.schema.json"),
    join(root, "schema/hull.schema.json"),
  ];
  return paths.map((path) => ({
    relativePath: relative(root, path).split(sep).join("/"),
    document: JSON.parse(readFileSync(path, "utf8")) as unknown,
  }));
}

function walk(directory: string): string[] {
  const files: string[] = [];
  for (const name of readdirSync(directory)) {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) files.push(...walk(path));
    else if (name.endsWith(".json")) files.push(path);
  }
  return files.sort();
}
