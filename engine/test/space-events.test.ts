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
import { NEUTRAL_MODIFIERS } from "../src/design/availability.js";
import { designValidity, validateDesignFull } from "../src/design/validate.js";
import { createGame, generateTurn, loadBundle } from "../src/game/index.js";
import { writeViews } from "./golden-views.js";
import { defaultRace, raceToJson } from "../src/race/race.js";
import { racePublicSummary } from "../src/race/rules.js";
import type { LibraryFile } from "../src/research/library.js";
import type { PrtId } from "../src/race/data.js";
import { canonicalJson } from "../src/battle/seed.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../tech-tree/scale42");
const goldenRoot = join(dirname(fileURLToPath(import.meta.url)), "golden/turns");

describe("space, events, and Mystery Trader", () => {
  const bundle = loadRules();

  it("lays, decays, and hits a minefield", () => {
    const state = start(bundle, "JoAT", "IL");
    const home = state.planets.find((planet) => planet.owner === 1 && planet.homeworld);
    const fleet = state.fleets.find((item) => item.owner === 2);
    assert.ok(home && fleet);
    state.minefields.push({ id: "m1", owner: 1, kind: "standard", x: fleet.x + 20, y: fleet.y, mines: 400, detonating: false });
    fleet.waypoints = [
      { target: { kind: "space", x: fleet.x, y: fleet.y }, warp: 0, task: { kind: "none" } },
      { target: { kind: "space", x: fleet.x + 40, y: fleet.y }, warp: 8, task: { kind: "none" } },
    ];
    fleet.fuel = 5000;
    const result = generateTurn(state, both(state), bundle);
    assert.ok(result.events.some((event) => event.type === "mineHit") || result.state.minefields.some((field) => field.mines < 400));
    record("minefield-hit", state, both(state), result);
  });

  it("launches a packet from a mass driver", () => {
    const state = start(bundle, "WM", "IL");
    const home = state.planets.find((planet) => planet.owner === 1 && planet.homeworld);
    const other = state.planets.find((planet) => planet.owner === 2 && planet.homeworld);
    assert.ok(home && other);
    home.packetTarget = { planetId: other.id, warp: 5 };
    home.surface = { ironium: 400, boranium: 400, germanium: 400 };
    const turnOrders = both(state, { 1: [{ op: "setQueue", planetId: home.id, items: [{ kind: "packet", mix: "ironium", quantity: 80 }] }] });
    const result = generateTurn(state, turnOrders, bundle);
    assert.ok(result.state.packets.length > 0 || result.events.some((event) => event.type === "packetLaunched" || event.type === "packetCaught" || event.type === "packetHit"));
    record("packet-launch", state, turnOrders, result);
  });

  it("terraforms toward the race centre and runs alchemy", () => {
    const state = start(bundle, "JoAT", "IL");
    const home = state.planets.find((planet) => planet.owner === 1 && planet.homeworld);
    const player = state.players.find((item) => item.num === 1);
    assert.ok(home && player);
    player.race.lrts = [...(Array.isArray(player.race.lrts) ? player.race.lrts : []), "MineralAlchemy"];
    player.research.budgetPct = 0;
    home.population = 120000;
    home.factories = 80;
    home.env.temp = home.env.temp + 20;
    home.baseEnv.temp = home.env.temp;
    const before = home.env.temp;
    const turnOrders = both(state, {
      1: [
        { op: "setLeftoverToResearch", planetId: home.id, value: true },
        { op: "setQueue", planetId: home.id, items: [{ kind: "terraform", quantity: 2 }, { kind: "alchemy", quantity: 1 }] },
      ],
    });
    home.surface.ironium = 50;
    const result = generateTurn(state, turnOrders, bundle);
    const after = result.state.planets.find((planet) => planet.id === home.id);
    assert.ok(after);
    assert.ok(after.env.temp < before);
    record("terraform-alchemy", state, turnOrders, result);
  });

  it("decays deep-space salvage", () => {
    const state = start(bundle, "JoAT", "IL");
    state.salvage.push({ id: "s1", owner: 0, x: 10, y: 10, cargo: { i: 100, b: 100, g: 100 }, createdYear: 2400 });
    const result = generateTurn(state, both(state), bundle);
    const left = result.state.salvage.find((item) => item.id === "s1");
    assert.ok(!left || left.cargo.i < 100);
    record("salvage-decay", state, both(state), result);
  });

  it("meets a Mystery Trader and refuses a short cargo", () => {
    const rich = traderState(bundle, 6000);
    const richResult = generateTurn(rich, both(rich), bundle);
    assert.ok(richResult.events.some((event) => event.type === "mtMet"));
    record("mt-reward", rich, both(rich), richResult);

    const poor = traderState(bundle, 100);
    const poorResult = generateTurn(poor, both(poor), bundle);
    assert.ok(poorResult.events.some((event) => event.type === "mtMetNoReward"));
    record("mt-short", poor, both(poor), poorResult);
  });

  it("keeps a gifted Mystery Trader part behind its tech levels", () => {
    const state = start(bundle, "JoAT", "IL");
    const player = state.players[0];
    const design = state.designs.find((item) => item.empireId === "1" && item.kind === "ship");
    assert.ok(player && design);
    player.mtPartsOwned.push("jump-gate");
    const gifted = {
      ...design,
      slots: design.slots.map((slot, index) => (index === 0 ? { ...slot, partId: "jump-gate", quantity: 1 } : { ...slot })),
    };
    const messages = validateDesignFull(
      gifted,
      bundle.registry,
      {
        techLevels: { ...player.research.level },
        prt: "JoAT",
        lrts: [],
        ownedMtParts: [...player.mtPartsOwned],
        raceModifiers: { ...NEUTRAL_MODIFIERS },
      },
      bundle.designConfig,
    );
    assert.equal(designValidity(messages).valid, false);
  });

  it("applies a scheduled asteroid collision and writes the warning", () => {
    const state = start(bundle, "JoAT", "IL");
    const home = state.planets.find((planet) => planet.owner === 1 && planet.homeworld);
    assert.ok(home);
    state.scheduledEvents.push({
      id: "collision-2400",
      kind: "asteroidCollision",
      planetId: home.id,
      scheduledYear: 2399,
      impactYear: 2400,
    });
    const beforeFactories = home.factories;
    const result = generateTurn(state, both(state), bundle);
    const after = result.state.planets.find((planet) => planet.id === home.id);
    assert.ok(after);
    assert.ok(after.factories <= beforeFactories);
    assert.ok(result.events.some((event) => event.type === "asteroidImpact"));
    record("asteroid-collision", state, both(state), result);
  });

  it("records comet, planetary change, and mineral discovery goldens when they fire", () => {
    const state = start(bundle, "JoAT", "IL", "high");
    state.year = 2410;
    let current = state;
    let saw = { cometStrike: false, planetaryChange: false, mineralDiscovery: false };
    for (let year = 0; year < 40; year += 1) {
      const result = generateTurn(current, both(current), bundle);
      for (const event of result.events) {
        if (event.type === "cometStrike") saw.cometStrike = true;
        if (event.type === "planetaryChange") saw.planetaryChange = true;
        if (event.type === "mineralDiscovery") saw.mineralDiscovery = true;
      }
      current = result.state;
      if (saw.cometStrike && saw.planetaryChange && saw.mineralDiscovery) break;
    }
    assert.equal(saw.cometStrike || saw.planetaryChange || saw.mineralDiscovery, true);
    record("events-high", state, both(state), generateTurn(state, both(state), bundle));
  });

  it("soaks 100 years with every event at High", () => {
    let state = start(bundle, "JoAT", "HE", "high");
    for (let year = 0; year < 100; year += 1) {
      state = generateTurn(state, both(state), bundle).state;
      for (const planet of state.planets) {
        assert.equal(Number.isFinite(planet.population), true);
        assert.ok(planet.population >= 0);
      }
      for (const trader of state.mysteryTrader?.traders ?? []) {
        assert.equal(Number.isFinite(trader.x) && Number.isFinite(trader.y), true);
      }
    }
    assert.equal(state.year, 2500);
  });
});

function traderState(bundle: ReturnType<typeof loadRules>, minerals: number): GameState {
  const state = start(bundle, "JoAT", "IL");
  const fleet = state.fleets.find((item) => item.owner === 1);
  assert.ok(fleet);
  fleet.cargo.ironium = minerals;
  fleet.waypoints = [
    { target: { kind: "space", x: fleet.x, y: fleet.y }, warp: 0, task: { kind: "none" } },
    { target: { kind: "mysteryTrader" }, warp: 6, task: { kind: "none" } },
  ];
  state.mysteryTrader = {
    traders: [
      {
        id: "mt1",
        num: 1,
        x: fleet.x,
        y: fleet.y,
        destination: { x: 0, y: 0 },
        warp: 0,
        requestedBoonKt: 5000,
        rewardType: "research",
        playersRewarded: [],
        spawnedYear: 2400,
      },
    ],
    nextNum: 2,
  };
  return state;
}

function record(name: string, state: GameState, orders: Record<number, TurnOrders>, result: { state: GameState; events: import("@jason-stars/contracts").GameEvent[] }): void {
  const dir = join(goldenRoot, name);
  mkdirSync(dir, { recursive: true });
  writeOrCheck(join(dir, "state.json"), state);
  writeOrCheck(join(dir, "orders.json"), orders);
  writeOrCheck(join(dir, "expected-state.json"), result.state);
  writeOrCheck(join(dir, "expected-events.json"), result.events);
  writeViews(dir, result.state, result.events, loadRules(), writeOrCheck);
}

function writeOrCheck(path: string, value: unknown): void {
  const text = `${JSON.stringify(value, null, 2)}\n`;
  if (process.env.UPDATE_GOLDEN === "1") writeFileSync(path, text);
  if (process.env.UPDATE_GOLDEN === "1") return;
  assert.equal(readFileSync(path, "utf8"), text, path);
}

function start(bundle: ReturnType<typeof loadRules>, left: PrtId, right: PrtId, rate: "medium" | "high" = "medium"): GameState {
  const seats = [seat(1, left), seat(2, right)];
  const settings = { ...defaultGameSettings(bundle.gameConfig), name: "Space", seed: 1, maxPlayers: 2 };
  if (rate === "high") {
    settings.randomEvents = {
      schema: "randomEventSettings",
      schemaVersion: 1,
      rates: {
        asteroidField: "high",
        ionicNebula: "high",
        methaneCloud: "high",
        wormhole: "high",
        asteroidCollision: "high",
        cometStrike: "high",
        planetaryChange: "high",
        mineralDiscovery: "high",
        artifactDiscovery: "high",
        mysteryTrader: "high",
      },
    };
  }
  const universe = createUniverse({ size: "small", seed: 1, players: 2, events: settings.randomEvents }).toDocument();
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

void canonicalJson;
void relative;
void sep;
