import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  battleSpeed,
  buildLibrary,
  fleetMaxWarp,
  fuelMg,
  hullFitMessage,
  initiative,
  shipMaxWarp,
  slotAccepts,
  validateDesign,
  type LibraryFile,
  type TechPart,
} from "../src/research/index.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../tech-tree/scale42");
const built = buildLibrary(readSeed());

describe("engine fitting", () => {
  it("limits warp to the slowest travel engine and the slowest ship", () => {
    const registry = ready();
    const cinder = part(registry, "cinder-drive");
    const pathfinder = part(registry, "pathfinder-drive");
    assert.equal(shipMaxWarp([cinder, pathfinder]), 6);
    assert.equal(fleetMaxWarp([6, 8, 7]), 6);
    const scout = part(registry, "scout");
    const messages = validateDesign(
      scout,
      [
        { part: cinder, slotType: "Engine" },
        { part: pathfinder, slotType: "Engine" },
      ],
      registry.slotTypes,
    );
    assert.ok(messages.some((message) => message.level === "warning" && message.message === "slowest engine limits warp to 6"));
  });

  it("keeps travel and maneuver engines in their own slots", () => {
    const registry = ready();
    const cinder = part(registry, "cinder-drive");
    const vector = part(registry, "vector-thruster");
    const scoop = part(registry, "radiating-hydro-ram-scoop");
    assert.equal(slotAccepts(registry.slotTypes, "Engine", vector), false);
    assert.equal(slotAccepts(registry.slotTypes, "ManeuverEngine", cinder), true);
    assert.equal(slotAccepts(registry.slotTypes, "ManeuverEngine", scoop), false);
    const cruiser = part(registry, "battle-cruiser");
    const refused = validateDesign(
      cruiser,
      [
        { part: vector, slotType: "Engine" },
        { part: scoop, slotType: "ManeuverEngine" },
      ],
      registry.slotTypes,
    );
    assert.ok(refused.some((message) => message.message.includes("maneuver engine")));
    assert.ok(refused.some((message) => message.message.includes("ram scoop")));
  });

  it("applies hull size windows and the seed engine lineup", () => {
    const registry = ready();
    const scout = part(registry, "scout");
    const cruiser = part(registry, "cruiser");
    const scoop = part(registry, "void-scoop");
    const pathfinder = part(registry, "pathfinder-drive");
    assert.match(hullFitMessage(scoop, scout) ?? "", /only fits/);
    assert.match(hullFitMessage(scoop, cruiser) ?? "", /only fits/);
    assert.equal(hullFitMessage(scoop, part(registry, "small-freighter")), null);
    assert.equal(hullFitMessage(scoop, part(registry, "battleship")), null);
    assert.equal(hullFitMessage(scoop, part(registry, "super-fuel-xport")), null);
    assert.match(hullFitMessage(scoop, part(registry, "fuel-transport")) ?? "", /only fits/);
    assert.match(hullFitMessage(pathfinder, cruiser) ?? "", /size rank 2/);
    assert.equal(hullFitMessage(pathfinder, scout), null);
    assert.equal(part(registry, "cinder-drive").techLevel.propulsion, 0);
    assert.equal(part(registry, "quick-jump-5").techLevel.propulsion, 2);
    assert.ok(part(registry, "fuel-mizer").requiresLRT.includes("IFE"));
    assert.equal(scoop.stats.ramScoop, true);
    assert.equal(scoop.minHullSizeRank, null);
    assert.ok(scoop.allowedHulls.includes("super-fuel-xport"));
    assert.equal(scoop.allowedHulls.includes("cruiser"), false);
    const slotted = [...registry.hulls.values()].filter((hull) => hull.maneuverEngineSlot).map((hull) => hull.name).sort();
    assert.deepEqual(slotted, ["Battle Cruiser", "Battleship", "Dreadnought", "Galleon", "Leviathan", "Meta Morph", "Nubian"]);
    for (const id of ["super-freighter", "privateer", "rogue", "warden", "cruiser", "mini-morph"]) {
      assert.equal(part(registry, id).maneuverEngineSlot, false, id);
    }
  });

  it("adds maneuver bonuses and charges fuel above free speed", () => {
    const registry = ready();
    const hull = part(registry, "battle-cruiser");
    const ion = part(registry, "ion-vector-drive");
    assert.equal(battleSpeed(hull, [], registry.config), 1);
    assert.equal(initiative(hull, []), 5);
    assert.equal(battleSpeed(hull, [ion], registry.config), 3);
    assert.equal(initiative(hull, [ion]), 6);
    const boosted = { ...ion, stats: { ...ion.stats, battleSpeedBonus: 20 } };
    assert.equal(battleSpeed(hull, [boosted], registry.config), registry.config.battleSpeed.max);
    const wild = { ...ion, stats: { ...ion.stats, initiativeBonus: 40 } };
    assert.equal(initiative(hull, [wild]), 45);
    const cinder = part(registry, "cinder-drive");
    const shared = { shipMassKT: 100, travelEngines: [cinder], distanceLy: 200, config: registry.config };
    assert.equal(fuelMg({ ...shared, warp: 1 }), 0);
    assert.equal(fuelMg({ ...shared, warp: 2 }), 30);
  });
});

function ready() {
  assert.equal(built.ok, true, built.ok ? "" : built.problems.slice(0, 8).join("\n"));
  if (!built.ok) throw new Error("library failed");
  return built.registry;
}

function part(registry: ReturnType<typeof ready>, id: string): TechPart {
  const found = registry.parts.get(id);
  if (!found) throw new Error(`missing ${id}`);
  return found;
}

function readSeed(): LibraryFile[] {
  const paths = [
    ...walk(join(root, "components")),
    ...walk(join(root, "hulls")),
    join(root, "slot-types.json"),
    join(root, "research-costs.json"),
    join(root, "research.config.json"),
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
  return files;
}
