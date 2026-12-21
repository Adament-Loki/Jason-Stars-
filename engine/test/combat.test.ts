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
  type ShipDesign,
  type TurnOrders,
} from "@jason-stars/contracts";
import { createUniverse } from "../src/index.js";
import { createGame, generateTurn, loadBundle, simulateKnownBattle } from "../src/game/index.js";
import { writeViews } from "./golden-views.js";
import { battleSetup, locationsOf } from "../src/game/combat.js";
import { defaultRace, raceToJson } from "../src/race/race.js";
import { racePublicSummary } from "../src/race/rules.js";
import type { LibraryFile } from "../src/research/library.js";
import type { PrtId } from "../src/race/data.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../tech-tree/scale42");
const goldenRoot = join(dirname(fileURLToPath(import.meta.url)), "golden/turns");

describe("combat", () => {
  const bundle = loadRules();

  it("does not fight teammates", () => {
    const state = start(bundle, [seat(1, "JoAT", "A"), seat(2, "HE", "A")]);
    armAt(state, 1, homeOf(state, 2));
    armAt(state, 2, homeOf(state, 2));
    const result = generateTurn(state, both(state), bundle);
    assert.equal(result.state.battles.length, 0);
    assert.equal(result.events.some((event) => event.type === "battle"), false);
  });

  it("records an ionic nebula battle with halved shields", () => {
    const state = ionicState(bundle);
    const location = locationsOf(state).find((item) => item.fleets.some((fleet) => fleet.owner === 1 && fleet.tokens.some((token) => token.quantity === 3)));
    assert.ok(location);
    const setup = battleSetup(state, location);
    assert.equal(setup.environment?.shieldFactor, 0.5);
    const result = generateTurn(state, both(state), bundle);
    assert.ok(result.state.battles.length >= 1);
    assert.equal(result.state.battles[0]?.record.banner?.includes("Ionic nebula"), true);
    writeGolden("ionic-nebula", state, both(state), result);
  });

  it("fights a 3-way battle at a starbase", () => {
    const state = threeWayState(bundle);
    const result = generateTurn(state, both(state), bundle);
    assert.ok(result.state.battles.length >= 1);
    assert.equal(result.events.some((event) => event.type === "battle"), true);
    writeGolden("3-way-starbase", state, both(state), result);
  });

  it("bombs and then invades", () => {
    const state = bombInvadeState(bundle);
    const target = state.planets.find((planet) => planet.owner === 2 && planet.homeworld);
    assert.ok(target);
    const before = target.population;
    const result = generateTurn(state, both(state), bundle);
    const after = result.state.planets.find((planet) => planet.id === target.id);
    assert.ok(after);
    assert.equal(result.events.some((event) => event.type === "bombed"), true);
    assert.equal(result.events.some((event) => event.type === "invaded"), true);
    assert.ok(after.population < before || after.owner === 1);
    writeGolden("bomb-invade", state, both(state), result);
  });

  it("refuses to simulate a design the seat has not seen", () => {
    const state = threeWayState(bundle);
    const location = locationsOf(state).find((item) => item.planet?.owner === 1);
    assert.ok(location);
    const setup = battleSetup(state, location);
    const denied = simulateKnownBattle(state, 1, setup, [1], bundle);
    assert.equal("ok" in denied && denied.ok === false, true);
    const enemy = setup.designs.find((design) => design.owner !== 1);
    assert.ok(enemy);
    const player = state.players[0];
    assert.ok(player);
    player.intel.designs[enemy.id] = {
      id: enemy.id,
      owner: enemy.owner,
      name: enemy.name,
      hullId: enemy.hullId,
      slots: enemy.slots.map((slot) => ({ slotIndex: slot.slotIndex, partId: slot.componentId, quantity: slot.count })),
    };
    for (const design of setup.designs) {
      if (design.owner === 1) continue;
      player.intel.designs[design.id] = {
        id: design.id,
        owner: design.owner,
        name: design.name,
        hullId: design.hullId,
        slots: design.slots.map((slot) => ({ slotIndex: slot.slotIndex, partId: slot.componentId, quantity: slot.count })),
      };
    }
    const allowed = simulateKnownBattle(state, 1, setup, [1, 2], bundle);
    assert.equal("battles" in allowed, true);
  });
});

function threeWayState(bundle: ReturnType<typeof loadRules>): GameState {
  const state = start(bundle, [seat(1, "JoAT"), seat(2, "HE"), seat(3, "WM")]);
  const home = homeOf(state, 1);
  armAt(state, 1, home, 4);
  armAt(state, 2, home, 4);
  armAt(state, 3, home, 4);
  return state;
}

function ionicState(bundle: ReturnType<typeof loadRules>): GameState {
  const state = start(bundle, [seat(1, "JoAT"), seat(2, "HE")]);
  const home = homeOf(state, 1);
  const x = home.x + 30;
  const y = home.y;
  armAt(state, 1, { id: "", x, y }, 3);
  armAt(state, 2, { id: "", x, y }, 3);
  state.hazards = [{
    id: "hazard-ionic",
    kind: "ionicNebula",
    x,
    y,
    radius: 20,
    createdYear: 2390,
    activeFromYear: 2391,
    expiresYear: null,
  }];
  return state;
}

function bombInvadeState(bundle: ReturnType<typeof loadRules>): GameState {
  const state = start(bundle, [seat(1, "JoAT"), seat(2, "IL")]);
  const target = homeOf(state, 2);
  target.starbase = null;
  target.defenses = 0;
  const bomber = addDesign(state, 1, "mini-bomber", [
    { slotIndex: 0, partId: "cinder-drive", quantity: 1 },
    { slotIndex: 1, partId: "lady-finger-bomb", quantity: 2 },
  ]);
  placeFleet(state, 1, bomber, target, 6, 0);
  const colony = state.designs.find((design) => design.empireId === "1" && design.hullId.includes("colony"));
  assert.ok(colony);
  const fleet = state.fleets.find((item) => item.owner === 1 && item.tokens[0]?.designId === colony.id);
  assert.ok(fleet);
  fleet.x = target.x + 10;
  fleet.y = target.y;
  fleet.orbiting = null;
  fleet.cargo.colonists = 20000;
  fleet.fuel = 100000;
  fleet.waypoints = [
    { target: { kind: "space", x: fleet.x, y: fleet.y }, warp: 0, task: { kind: "none" } },
    { target: { kind: "planet", id: target.id }, warp: 6, task: { kind: "colonize" } },
  ];
  const home = homeOf(state, 1);
  home.population -= 20000;
  return state;
}

function armAt(state: GameState, owner: number, at: { id: string; x: number; y: number }, quantity = 2): void {
  const design = addDesign(state, owner, "destroyer", [
    { slotIndex: 0, partId: "cinder-drive", quantity: 1 },
    { slotIndex: 1, partId: "laser", quantity: 1 },
    { slotIndex: 2, partId: "laser", quantity: 1 },
  ]);
  placeFleet(state, owner, design, at, quantity, 0);
}

function addDesign(
  state: GameState,
  owner: number,
  hullId: string,
  slots: ShipDesign["slots"],
): ShipDesign {
  const id = `d${state.nextId.design}`;
  state.nextId.design += 1;
  const design: ShipDesign = {
    id,
    empireId: String(owner),
    kind: "ship",
    name: hullId,
    notes: "",
    hullId,
    imageIndex: 0,
    slots,
    version: 1,
    createdTurn: 0,
    libraryVersion: "test",
    ownerKind: "own",
    obsolete: false,
  };
  state.designs.push(design);
  return design;
}

function placeFleet(
  state: GameState,
  owner: number,
  design: ShipDesign,
  at: { id: string; x: number; y: number },
  quantity: number,
  colonists: number,
): void {
  const id = `f${state.nextId.fleet}`;
  state.nextId.fleet += 1;
  const num = state.fleets.filter((fleet) => fleet.owner === owner).length + 1;
  state.fleets.push({
    id,
    owner,
    name: design.name,
    num,
    x: at.x,
    y: at.y,
    orbiting: at.id || null,
    tokens: [{ designId: design.id, quantity, damagedQuantity: 0, damagePerShip: 0 }],
    cargo: { ironium: 0, boranium: 0, germanium: 0, colonists },
    fuel: 200,
    waypoints: [],
    battlePlanId: "default",
    repeatOrders: false,
    heading: null,
    age: 0,
    idleTurns: 0,
  });
}

function homeOf(state: GameState, owner: number) {
  const home = state.planets.find((planet) => planet.owner === owner && planet.homeworld);
  assert.ok(home);
  return home;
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

function start(bundle: ReturnType<typeof loadRules>, seats: Seat[]): GameState {
  const settings = { ...defaultGameSettings(bundle.gameConfig), name: "Combat", seed: 1, maxPlayers: seats.length };
  const universe = createUniverse({ size: "small", seed: 1, players: seats.length }).toDocument();
  return createGame({
    settings,
    seats,
    initialDiplomacy: buildInitialDiplomacy(settings, seats),
    universe,
    rules: bundle,
  });
}

function both(state: GameState): Record<number, TurnOrders> {
  const out: Record<number, TurnOrders> = {};
  for (const player of state.players) {
    out[player.num] = {
      schema: "turnOrders",
      schemaVersion: 1,
      gameId: "g1",
      year: state.year,
      playerNum: player.num,
      expectedStateVersion: 0,
      ops: [],
      submitted: true,
    };
  }
  return out;
}

function seat(num: number, prt: PrtId, team: string | null = null): Seat {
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
    team,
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
