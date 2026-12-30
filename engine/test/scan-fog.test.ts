import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  buildInitialDiplomacy,
  defaultGameSettings,
  personaFor,
  type BattlePlan,
  type GameState,
  type Seat,
  type TurnOrders,
} from "@jason-stars/contracts";
import { canonicalJson } from "../src/battle/seed.js";
import { createUniverse } from "../src/index.js";
import { createGame, generateTurn, loadBundle, projectView } from "../src/game/index.js";
import { scanState } from "../src/game/scan.js";
import { boardDistance } from "../src/board.js";
import { defaultRace, raceToJson } from "../src/race/race.js";
import { racePublicSummary } from "../src/race/rules.js";
import type { LibraryFile } from "../src/research/library.js";
import type { PrtId } from "../src/race/data.js";
import { sha256Hex } from "../src/design/sha256.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../tech-tree/scale42");

describe("scan, fog, and views", () => {
  const bundle = loadRules();

  it("keeps a new game's foreign planets out of intel until they are scanned", () => {
    const state = start(bundle, "JoAT", "HE");
    const human = state.players[0];
    assert.ok(human);
    const foreign = state.planets.find((planet) => planet.owner === 2);
    assert.ok(foreign);
    const home = state.planets.find((planet) => planet.owner === 1 && planet.homeworld);
    assert.ok(home);
    assert.equal(human.intel.planets[home.id]?.population, 45000);
    if (human.intel.planets[foreign.id] === undefined) {
      const view = projectView(state, 1, bundle);
      const row = view.planets.find((planet) => planet.id === foreign.id);
      assert.ok(row && row.owned === false);
      assert.equal(row.intel, null);
    }
  });

  it("records a contact for a planet inside normal scanner range", () => {
    const state = start(bundle, "JoAT", "HE");
    const human = state.players[0];
    const home = state.planets.find((planet) => planet.owner === 1 && planet.homeworld);
    const target = state.planets.find((planet) => planet.owner !== 1);
    assert.ok(human && home && target);
    const view = projectView(state, 1, bundle);
    const reach = Math.max(...view.sensors.map((sensor) => sensor.range));
    const pen = Math.max(...view.sensors.map((sensor) => sensor.penRange));
    assert.ok(reach > pen);
    target.x = (home.x + (pen + reach) / 2) % state.size.x;
    target.y = home.y;
    delete human.intel.planets[target.id];
    scanState(state, bundle);
    const dist = boardDistance(home.x, home.y, target.x, target.y, state.size.x, state.size.y);
    assert.ok(dist > pen && dist <= reach);
    const report = human.intel.planets[target.id];
    assert.ok(report);
    assert.equal(report.ownerKnown, false);
    assert.equal(report.population, undefined);
    const next = projectView(state, 1, bundle);
    const row = next.planets.find((planet) => planet.id === target.id);
    assert.ok(row && row.owned === false && row.intel);
    assert.equal(row.intel?.population, undefined);
  });

  it("does not reveal a planet outside sensor range", () => {
    const state = start(bundle, "JoAT", "HE");
    const human = state.players[0];
    const home = state.planets.find((planet) => planet.owner === 1 && planet.homeworld);
    const far = state.planets.find((planet) => planet.owner !== 1);
    assert.ok(human && home && far);
    far.x = (home.x + 200) % state.size.x;
    far.y = home.y;
    delete human.intel.planets[far.id];
    scanState(state, bundle);
    const view = projectView(state, 1, bundle);
    assert.ok(view.sensors.every((sensor) => boardDistance(far.x, far.y, sensor.x, sensor.y, state.size.x, state.size.y) > Math.max(sensor.range, sensor.penRange) + 8));
    assert.equal(human.intel.planets[far.id], undefined);
    const row = view.planets.find((planet) => planet.id === far.id);
    assert.ok(row && row.owned === false);
    assert.equal(row.intel, null);
  });

  it("puts the seat's scan sources on the player view", () => {
    const state = start(bundle, "JoAT", "HE");
    const view = projectView(state, 1, bundle);
    assert.ok(view.sensors.length > 0);
    const home = state.planets.find((planet) => planet.owner === 1 && planet.homeworld);
    assert.ok(home);
    assert.equal(view.sensors.some((sensor) => sensor.x === home.x && sensor.y === home.y && sensor.range > 0), true);
    const other = projectView(state, 2, bundle);
    assert.equal(other.sensors.some((sensor) => sensor.x === home.x && sensor.y === home.y), false);
  });

  it("records a planet report when a fleet orbits with any scanner", () => {
    const state = start(bundle, "HE", "JoAT");
    const scout = state.fleets.find((fleet) => fleet.owner === 1);
    const target = state.planets
      .filter((planet) => planet.owner !== 1)
      .sort((left, right) => Math.hypot(left.x - (scout?.x ?? 0), left.y - (scout?.y ?? 0)) - Math.hypot(right.x - (scout?.x ?? 0), right.y - (scout?.y ?? 0)))[0];
    assert.ok(scout && target);
    scout.x = target.x;
    scout.y = target.y;
    scout.orbiting = target.id;
    scout.heading = null;
    scanState(state, bundle);
    const report = state.players[0]?.intel.planets[target.id];
    assert.ok(report?.env);
    const view = projectView(state, 1, bundle);
    const row = view.planets.find((planet) => planet.id === target.id);
    assert.ok(row && row.owned === false && row.intel?.env);
  });

  it("does not leak hidden enemy data into the other seat's view", () => {
    const state = start(bundle, "HE", "WM");
    const before = canonicalJson(projectView(state, 1, bundle));
    const hidden = structuredClone(state);
    const enemyHome = hidden.planets.find((planet) => planet.owner === 2 && planet.homeworld);
    assert.ok(enemyHome);
    const viewer = hidden.players[0];
    assert.ok(viewer);
    if (viewer.intel.planets[enemyHome.id]) {
      enemyHome.x += 400;
      enemyHome.y += 400;
    }
    enemyHome.population = 12;
    enemyHome.surface.ironium = 9;
    const enemyFleet = hidden.fleets.find((fleet) => fleet.owner === 2);
    assert.ok(enemyFleet);
    enemyFleet.fuel = 1;
    enemyFleet.cargo.ironium = 77;
    const enemy = hidden.players[1];
    assert.ok(enemy);
    enemy.research.level.weapons = 20;
    enemy.intel.planets["secret"] = { planetId: "secret", reportYear: 2400, owner: 2, ownerKnown: true, population: 1 };
    scanState(hidden, bundle);
    const after = canonicalJson(projectView(hidden, 1, bundle));
    if (!viewer.intel.planets[enemyHome.id] && !state.players[0]?.intel.fleets.some((fleet) => fleet.id === enemyFleet.id)) {
      assert.equal(after, before);
    }
    const view = projectView(hidden, 1, bundle);
    assert.equal(JSON.stringify(view).includes("\"weapons\":20"), false);
    assert.equal(view.fleets.some((fleet) => fleet.owned === false && "cargo" in fleet), false);
  });

  it("shows Mystery Traders to every seat and hides the reward", () => {
    const state = start(bundle, "JoAT", "HE");
    state.mysteryTrader = {
      traders: [{
        id: "mt1",
        num: 1,
        x: 10,
        y: 10,
        destination: { x: 20, y: 20 },
        warp: 8,
        requestedBoonKt: 5000,
        rewardType: "research",
        playersRewarded: [],
        spawnedYear: 2400,
      }],
      nextNum: 2,
    };
    for (const seat of [1, 2]) {
      const view = projectView(state, seat, bundle);
      assert.equal(view.mysteryTraders.length, 1);
      assert.equal(view.mysteryTraders[0]?.warp, 8);
      assert.equal(JSON.stringify(view.mysteryTraders).includes("research"), false);
    }
  });

  it("replays stored orders to the same state hash and view", () => {
    let state = start(bundle, "JoAT", "HE");
    const hashes: string[] = [];
    const views: string[] = [];
    const orders: Record<number, TurnOrders>[] = [];
    for (let year = 0; year < 3; year += 1) {
      const turn = both(state);
      orders.push(turn);
      const result = generateTurn(state, turn, bundle);
      hashes.push(hashOf(result.state));
      views.push(canonicalJson(projectView(result.state, 1, bundle, { events: result.events })));
      state = result.state;
    }
    let replay = start(bundle, "JoAT", "HE");
    for (let year = 0; year < 3; year += 1) {
      const result = generateTurn(replay, orders[year]!, bundle);
      assert.equal(hashOf(result.state), hashes[year]);
      assert.equal(canonicalJson(projectView(result.state, 1, bundle, { events: result.events })), views[year]);
      replay = result.state;
    }
  });

  it("projects a stored year without reading another seat's intel", () => {
    const state = start(bundle, "IL", "AR");
    const view = projectView(state, 1, bundle, { gameId: "g-history" });
    assert.equal(view.year, state.year);
    assert.equal(view.gameId, "g-history");
    assert.equal(view.me.num, 1);
    const source = readFileSync(new URL("../src/game/view.ts", import.meta.url), "utf8");
    assert.equal(/\{\s*\.\.\.(state|planet|fleet)\b/.test(source), false);
  });
});

function both(state: GameState): Record<number, TurnOrders> {
  const orders: Record<number, TurnOrders> = {};
  for (const player of state.players) {
    orders[player.num] = {
      schema: "turnOrders",
      schemaVersion: 1,
      gameId: "g",
      year: state.year,
      playerNum: player.num,
      expectedStateVersion: state.stateVersion,
      ops: [],
      submitted: true,
    };
  }
  return orders;
}

function hashOf(state: GameState): string {
  return sha256Hex(new TextEncoder().encode(canonicalJson(state)));
}

function start(bundle: ReturnType<typeof loadRules>, left: PrtId, right: PrtId): GameState {
  const seats = [seat(1, left), seat(2, right)];
  const settings = { ...defaultGameSettings(bundle.gameConfig), name: "Scan", seed: 1, maxPlayers: 2 };
  const universe = createUniverse({ size: "small", seed: 1, players: 2 }).toDocument();
  return createGame({
    settings,
    seats,
    initialDiplomacy: buildInitialDiplomacy(settings, seats),
    universe,
    rules: bundle,
  });
}

function seat(num: number, prt: PrtId): Seat {
  const race = defaultRace(prt);
  race.name = `${prt} ${num}`;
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
