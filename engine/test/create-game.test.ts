import assert from "node:assert/strict";
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { Ajv2020 } from "ajv/dist/2020.js";
import {
  buildInitialDiplomacy,
  defaultGameSettings,
  personaFor,
  type GameSettings,
  type Seat,
} from "@jason-stars/contracts";
import { createUniverse } from "../src/index.js";
import { createGame, loadBundle, rulesVersion } from "../src/game/index.js";
import { axisCentre } from "../src/race/hab.js";
import { defaultRace, raceToJson } from "../src/race/race.js";
import { racePublicSummary } from "../src/race/rules.js";
import type { BattlePlan } from "@jason-stars/contracts";
import type { LibraryFile } from "../src/research/library.js";
import type { PrtId } from "../src/race/data.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../tech-tree/scale42");
const goldenDir = join(dirname(fileURLToPath(import.meta.url)), "golden");
const schemaDir = join(dirname(fileURLToPath(import.meta.url)), "../../contracts/schema");

describe("create game", () => {
  const bundle = loadRules();

  it("hashes the same rules documents the same way", () => {
    assert.equal(bundle.hash, rulesVersion(bundle.files));
    assert.equal(bundle.hash.length, 64);
    assert.equal(loadRules().hash, bundle.hash);
  });

  it("fits homeworlds, starter fleets, and PRT packages", () => {
    const universe = createUniverse({ size: "small", seed: 1, players: 2 }).toDocument();
    const before = JSON.stringify(universe);
    const state = start(bundle, universe, [seat(1, "JoAT"), seat(2, "HE")]);
    assert.equal(JSON.stringify(universe), before);
    assert.equal(state.year, 2400);
    assert.equal(state.engineVersion, "e6");
    assert.equal(state.rulesVersion, bundle.hash);
    const human = state.players[0];
    const he = state.players[1];
    assert.ok(human && he);
    const home = state.planets.find((planet) => planet.owner === 1 && planet.homeworld);
    assert.ok(home);
    const race = defaultRace("JoAT");
    assert.deepEqual(home.env, {
      grav: axisCentre(race.lo[0], race.hi[0]),
      temp: axisCentre(race.lo[1], race.hi[1]),
      rad: axisCentre(race.lo[2], race.hi[2]),
    });
    assert.equal(home.population, 45000);
    assert.ok(home.conc.ironium >= 30 && home.conc.boranium >= 30 && home.conc.germanium >= 30);
    assert.equal(home.surface.ironium, 500);
    const heHome = state.planets.find((planet) => planet.owner === 2 && planet.homeworld);
    assert.ok(heHome);
    const mini = state.designs.find((design) => design.empireId === "2" && design.hullId === "mini-colony-ship");
    assert.ok(mini?.slots.some((slot) => slot.partId === "settlers-delight"));
    assert.equal(state.designs.some((design) => design.empireId === "2" && design.hullId === "colony-ship"), false);
    const owned = state.planets.filter((planet) => planet.owner === 1);
    assert.ok(owned.length >= 1);
    if (owned.length > 1) {
      const base = state.designs.find((design) => design.empireId === "1" && design.kind === "starbase");
      assert.ok(base?.slots.some((slot) => slot.partId === "stargate-100-250"));
    }
    assert.equal(human.relations["2"], "enemy");
    assert.equal(state.fleets.some((fleet) => fleet.owner === 1 && fleet.orbiting === home.id), true);
    assert.equal(human.battlePlans.some((plan) => plan.id === "default"), true);
    assert.equal(human.intel.planets[home.id]?.ownerKnown, true);
    assert.equal(human.intel.planets[home.id]?.population, 45000);
  });

  it("gives AR a starbase and no factories", () => {
    const universe = createUniverse({ size: "small", seed: 1, players: 2 }).toDocument();
    const state = start(bundle, universe, [seat(1, "AR"), seat(2, "IL")]);
    const home = state.planets.find((planet) => planet.owner === 1 && planet.homeworld);
    assert.ok(home);
    assert.equal(home.factories, 0);
    assert.equal(home.mines, 0);
    assert.equal(home.defenses, 0);
    assert.equal(home.scanner, false);
    assert.ok(home.starbase);
  });

  it("settles a JoAT second planet when one is in range", () => {
    const universe = createUniverse({ size: "small", seed: 10, players: 2 }).toDocument();
    const state = createGame({
      settings: { ...defaultGameSettings(bundle.gameConfig), name: "Second", seed: 10, maxPlayers: 2 },
      seats: [seat(1, "JoAT"), seat(2, "IL")],
      initialDiplomacy: buildInitialDiplomacy(
        { ...defaultGameSettings(bundle.gameConfig), name: "Second", seed: 10, maxPlayers: 2 },
        [seat(1, "JoAT"), seat(2, "IL")],
      ),
      universe,
      rules: bundle,
    });
    const owned = state.planets.filter((planet) => planet.owner === 1);
    assert.equal(owned.length, 2);
    const second = owned.find((planet) => !planet.homeworld);
    assert.ok(second);
    assert.equal(second.population, 25000);
    assert.ok(second.starbase);
    const base = state.designs.find((design) => design.empireId === "1" && design.kind === "starbase");
    assert.ok(base?.slots.some((slot) => slot.partId === "stargate-100-250"));
  });

  it("gives WM a mass driver on the starting starbase", () => {
    const universe = createUniverse({ size: "small", seed: 1, players: 2 }).toDocument();
    const state = start(bundle, universe, [seat(1, "WM"), seat(2, "IL")]);
    const base = state.designs.find((design) => design.empireId === "1" && design.kind === "starbase");
    assert.ok(base?.slots.some((slot) => slot.partId === "mass-driver-5"));
  });

  it("keeps teammates friends and copies the rules hash into goldens", () => {
    const cases = goldenCases();
    mkdirSync(goldenDir, { recursive: true });
    const validate = stateValidator();
    for (const item of cases) {
      const universe = createUniverse({ size: "small", seed: 1, players: item.seats.length }).toDocument();
      const state = start(bundle, universe, item.seats, item.settings);
      assert.equal(validate(state), true, ajvText(validate));
      if (item.name === "create-relations") {
        assert.equal(state.players[0]?.relations["2"], "friend");
        assert.equal(state.players[2]?.relations["4"], "friend");
      }
      const path = join(goldenDir, `${item.name}.json`);
      const text = `${JSON.stringify(state, null, 2)}\n`;
      if (process.env.WRITE_GOLDENS === "1") writeFileSync(path, text);
      assert.equal(readFileSync(path, "utf8"), text, path);
    }
  });
});

function goldenCases(): { name: string; seats: Seat[]; settings?: Partial<GameSettings> }[] {
  return [
    { name: "create-2", seats: [seat(1, "JoAT"), seat(2, "IL")] },
    { name: "create-4", seats: [seat(1, "JoAT"), seat(2, "HE"), seat(3, "AR"), seat(4, "WM")] },
    { name: "create-he", seats: [seat(1, "HE"), seat(2, "IL")] },
    { name: "create-ar", seats: [seat(1, "AR"), seat(2, "IL")] },
    { name: "create-joat", seats: [seat(1, "JoAT"), seat(2, "IL")] },
    { name: "create-il", seats: [seat(1, "IL"), seat(2, "HE")] },
    { name: "create-wm", seats: [seat(1, "WM"), seat(2, "IL")] },
    {
      name: "create-relations",
      seats: [
        seat(1, "JoAT", { team: "A" }),
        seat(2, "IL", { team: "A" }),
        seat(3, "HE", { alliance: "1" }),
        seat(4, "WM", { alliance: "1" }),
      ],
    },
  ];
}

function start(
  bundle: ReturnType<typeof loadRules>,
  universe: ReturnType<ReturnType<typeof createUniverse>["toDocument"]>,
  seats: Seat[],
  extra: Partial<GameSettings> = {},
) {
  const config = bundle.gameConfig;
  const settings: GameSettings = {
    ...defaultGameSettings(config),
    name: "Golden",
    seed: 1,
    maxPlayers: seats.length,
    ...extra,
  };
  return createGame({
    settings,
    seats,
    initialDiplomacy: buildInitialDiplomacy(settings, seats),
    universe,
    rules: bundle,
  });
}

function seat(num: number, prt: PrtId, extra: Partial<Seat> = {}): Seat {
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
    ...extra,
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

function stateValidator() {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  for (const name of ["battle-plan.schema.json", "game/defs.schema.json", "game/game-state.schema.json"]) {
    ajv.addSchema(JSON.parse(readFileSync(join(schemaDir, name), "utf8")));
  }
  const validate = ajv.getSchema("game-state.schema.json");
  assert.ok(validate);
  return validate;
}

function ajvText(validate: { errors?: unknown }): string {
  return JSON.stringify(validate.errors ?? []);
}
