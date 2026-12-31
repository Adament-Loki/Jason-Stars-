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
  type Seat,
  type TurnOrders,
} from "@jason-stars/contracts";
import { createUniverse } from "../src/index.js";
import { createGame, loadBundle, validateOrders } from "../src/game/index.js";
import { defaultRace, raceToJson } from "../src/race/race.js";
import { racePublicSummary } from "../src/race/rules.js";
import type { LibraryFile } from "../src/research/library.js";
import type { PrtId } from "../src/race/data.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../tech-tree/scale42");

describe("battle plan orders", () => {
  it("lets a draft edit a plan copied earlier in the same order list", () => {
    const bundle = loadRules();
    const seats = [seat(1, "JoAT"), seat(2, "IL")];
    const settings = { ...defaultGameSettings(bundle.gameConfig), name: "Plans", seed: 1, maxPlayers: 2 };
    const universe = createUniverse({ size: "small", seed: 1, players: 2 }).toDocument();
    const state = createGame({ settings, seats, initialDiplomacy: buildInitialDiplomacy(settings, seats), universe, rules: bundle });
    const base = state.players[0]!.battlePlans.find((plan) => plan.id === "default");
    assert.ok(base);
    const copy: BattlePlan = { ...base, id: "custom-copy", name: "Default copy", builtIn: false, isDefault: false };
    const edited: BattlePlan = { ...copy, name: "Escort line", tactic: "maximizeDamage", targets: [{ class: "starbase" }, { class: "unarmed" }] };
    const orders: TurnOrders = {
      schema: "turnOrders",
      schemaVersion: 1,
      gameId: "g1",
      year: state.year,
      playerNum: 1,
      expectedStateVersion: state.stateVersion,
      ops: [
        { op: "createBattlePlan", plan: copy },
        { op: "updateBattlePlan", plan: edited },
      ],
      submitted: false,
    };
    assert.deepEqual(validateOrders(state, orders, bundle), []);
  });
});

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
  return files;
}
