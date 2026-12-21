import assert from "node:assert/strict";
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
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
import { createUniverse } from "../src/index.js";
import { createGame, generateTurn, loadBundle, validateOrders } from "../src/game/index.js";
import { writeViews } from "./golden-views.js";
import { estimateRoute } from "../src/game/estimates.js";
import { defaultRace, raceToJson } from "../src/race/race.js";
import { racePublicSummary } from "../src/race/rules.js";
import type { LibraryFile } from "../src/research/library.js";
import type { PrtId } from "../src/race/data.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../tech-tree/scale42");
const goldenRoot = join(dirname(fileURLToPath(import.meta.url)), "golden/turns");

describe("fleets and movement", () => {
  const bundle = loadRules();

  it("splits, merges, and moves cargo by hand", () => {
    const state = start(bundle);
    const fleet = state.fleets.find((item) => item.owner === 1);
    assert.ok(fleet);
    fleet.tokens[0]!.quantity = 2;
    const split = orders(1, [{ op: "splitFleet", fleetId: fleet.id, tokens: [{ designId: fleet.tokens[0]!.designId, quantity: 1 }], newFleetTempId: "tmp:split", cargoShare: 0 }]);
    assert.deepEqual(validateOrders(state, split, bundle), []);
    const afterSplit = generateTurn(state, both(state, { 1: split.ops }), bundle).state;
    const owned = afterSplit.fleets.filter((item) => item.owner === 1);
    assert.equal(owned.length, state.fleets.filter((item) => item.owner === 1).length + 1);
    const [left, right] = owned;
    assert.ok(left && right);
    const merged = generateTurn(afterSplit, both(afterSplit, { 1: [{ op: "mergeFleets", targetFleetId: left.id, fleetIds: [right.id] }] }), bundle).state;
    assert.equal(merged.fleets.filter((item) => item.owner === 1).length, state.fleets.filter((item) => item.owner === 1).length);
  });

  it("colonizes an unowned world and records the golden", () => {
    const state = colonyState(bundle);
    const result = generateTurn(state, both(state), bundle);
    const planet = result.state.planets.find((item) => item.id === state.planets.find((row) => row.owner === null)?.id);
    assert.ok(result.state.planets.some((item) => item.owner === 1 && !item.homeworld));
    assert.equal(result.state.fleets.some((fleet) => fleet.owner === 1 && fleet.cargo.colonists > 0 && fleet.waypoints[0]?.task.kind === "colonize"), false);
    writeGolden("colonization-race", state, both(state), result);
    void planet;
  });

  it("stops a fleet that runs out of fuel", () => {
    const state = start(bundle);
    const fleet = state.fleets.find((item) => item.owner === 1);
    const home = state.planets.find((item) => item.owner === 1 && item.homeworld);
    const dest = state.planets.find((item) => item.owner === null);
    assert.ok(fleet && home && dest);
    fleet.fuel = 1;
    fleet.waypoints = [
      { target: { kind: "planet", id: home.id }, warp: 0, task: { kind: "none" } },
      { target: { kind: "planet", id: dest.id }, warp: 6, task: { kind: "none" } },
    ];
    const before = { x: fleet.x, y: fleet.y };
    const result = generateTurn(state, both(state), bundle);
    const moved = result.state.fleets.find((item) => item.id === fleet.id);
    assert.ok(moved);
    assert.equal(moved.fuel, 0);
    assert.ok(moved.x !== dest.x || moved.y !== dest.y);
    assert.ok(result.events.some((event) => event.type === "outOfFuel"));
    writeGolden("fuel-out", state, both(state), result);
    void before;
  });

  it("scraps a fleet over its own planet", () => {
    const state = start(bundle);
    const fleet = state.fleets.find((item) => item.owner === 1);
    const home = state.planets.find((item) => item.owner === 1 && item.homeworld);
    assert.ok(fleet && home);
    const iron = home.surface.ironium;
    fleet.waypoints = [{ target: { kind: "planet", id: home.id }, warp: 0, task: { kind: "scrap" } }];
    const result = generateTurn(state, both(state), bundle);
    assert.equal(result.state.fleets.some((item) => item.id === fleet.id), false);
    const after = result.state.planets.find((item) => item.id === home.id);
    assert.ok(after);
    assert.ok(after.surface.ironium >= iron);
    writeGolden("scrap", state, both(state), result);
  });

  it("damages a fleet that crosses an asteroid field above safe warp", () => {
    const state = start(bundle);
    const fleet = state.fleets.find((item) => item.owner === 1);
    const home = state.planets.find((item) => item.owner === 1 && item.homeworld);
    assert.ok(fleet && home);
    const dest = { x: home.x + 40, y: home.y };
    state.hazards = [{
      id: "h-test",
      kind: "asteroidField",
      x: home.x + 20,
      y: home.y,
      radius: 15,
      createdYear: 2390,
      activeFromYear: 2391,
      expiresYear: null,
    }];
    fleet.fuel = 100000;
    fleet.waypoints = [
      { target: { kind: "planet", id: home.id }, warp: 0, task: { kind: "none" } },
      { target: { kind: "space", x: dest.x, y: dest.y }, warp: 7, task: { kind: "none" } },
    ];
    const result = generateTurn(state, both(state), bundle);
    assert.ok(result.events.some((event) => event.type === "asteroidHit") || result.state.fleets.find((item) => item.id === fleet.id)?.tokens.some((token) => token.damagePerShip > 0));
    writeGolden("asteroid-field", state, both(state), result);
  });

  it("estimates a route without moving the fleet", () => {
    const state = start(bundle);
    const fleet = state.fleets.find((item) => item.owner === 1);
    const dest = state.planets.find((item) => item.owner === null);
    assert.ok(fleet && dest);
    fleet.waypoints = [
      { target: { kind: "space", x: fleet.x, y: fleet.y }, warp: 0, task: { kind: "none" } },
      { target: { kind: "planet", id: dest.id }, warp: 6, task: { kind: "none" } },
    ];
    const estimate = estimateRoute(state, fleet, bundle);
    assert.ok(estimate.years >= 1);
    assert.equal(typeof estimate.legs[0]?.expectedHits, "number");
    assert.equal(typeof estimate.legs[0]?.expectedDamage, "number");
    assert.ok(estimate.legs[0]?.shortcut === null || typeof estimate.legs[0]?.shortcut?.id === "string");
    assert.equal(fleet.x, state.fleets.find((item) => item.id === fleet.id)?.x);
  });
});

function colonyState(bundle: ReturnType<typeof loadRules>): GameState {
  const state = start(bundle);
  const fleet = state.fleets.find((item) => item.owner === 1 && state.designs.find((design) => design.id === item.tokens[0]?.designId)?.hullId.includes("colony"));
  const home = state.planets.find((item) => item.owner === 1 && item.homeworld);
  const target = state.planets.find((item) => item.owner === null);
  assert.ok(fleet && home && target);
  fleet.x = target.x;
  fleet.y = target.y;
  fleet.orbiting = target.id;
  fleet.cargo.colonists = 2500;
  home.population -= 2500;
  fleet.waypoints = [{ target: { kind: "planet", id: target.id }, warp: 0, task: { kind: "colonize" } }];
  return state;
}

function writeGolden(name: string, state: GameState, ordersBySeat: Record<number, TurnOrders>, result: { state: GameState; events: import("@jason-stars/contracts").GameEvent[] }): void {
  const dir = join(goldenRoot, name);
  mkdirSync(dir, { recursive: true });
  writeOrCheck(join(dir, "state.json"), state);
  writeOrCheck(join(dir, "orders.json"), ordersBySeat);
  writeOrCheck(join(dir, "expected-state.json"), result.state);
  writeOrCheck(join(dir, "expected-events.json"), result.events);
  writeViews(dir, result.state, result.events, loadRules(), writeOrCheck);
}

function writeOrCheck(path: string, value: unknown): void {
  const text = `${JSON.stringify(value, null, 2)}\n`;
  if (process.env.UPDATE_GOLDEN === "1") writeFileSync(path, text);
  else assert.equal(readFileSync(path, "utf8"), text, path);
}

function start(bundle: ReturnType<typeof loadRules>): GameState {
  const seats = [seat(1, "JoAT"), seat(2, "IL")];
  const settings = { ...defaultGameSettings(bundle.gameConfig), name: "Fleets", seed: 1, maxPlayers: 2 };
  const universe = createUniverse({ size: "small", seed: 1, players: 2 }).toDocument();
  return createGame({ settings, seats, initialDiplomacy: buildInitialDiplomacy(settings, seats), universe, rules: bundle });
}

function both(state: GameState, ops: Record<number, TurnOrders["ops"]> = {}): Record<number, TurnOrders> {
  const out: Record<number, TurnOrders> = {};
  for (const player of state.players) out[player.num] = orders(player.num, ops[player.num] ?? [], state.year);
  return out;
}

function orders(playerNum: number, ops: TurnOrders["ops"], year = 2400): TurnOrders {
  return { schema: "turnOrders", schemaVersion: 1, gameId: "g1", year, playerNum, expectedStateVersion: 0, ops, submitted: true };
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
  const paths = [...walk(join(root, "components")), ...walk(join(root, "hulls")), join(root, "slot-types.json"), join(root, "research-costs.json"), join(root, "research.config.json"), join(root, "design.config.json"), join(root, "trait-map.json"), join(root, "schema/component.schema.json"), join(root, "schema/hull.schema.json")];
  return paths.map((path) => ({ relativePath: relative(root, path).split(sep).join("/"), document: JSON.parse(readFileSync(path, "utf8")) as unknown }));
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
