import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { ORIGINAL_REFERENCE_SUM, assignSortNumbers, buildLibrary, initialResearchState, researchProfileFromRace, researchView, type LibraryFile } from "../src/research/index.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../tech-tree/scale42");

describe("tech library", () => {
  const files = readSeed();
  const built = buildLibrary(files);

  it("loads the seed library", () => {
    assert.equal(built.ok, true, built.ok ? "" : built.problems.slice(0, 20).join("\n"));
    if (!built.ok) return;
    assert.equal(built.registry.componentCount, 250);
    assert.equal(built.registry.hullCount, 41);
    assert.equal(built.registry.designConfig?.movementModel, "repo");
    assert.equal(built.registry.designConfig?.featureFlags.FEATURE_BALANCE_SANDBOX, false);
    const battleship = built.registry.hulls.get("battleship");
    assert.ok(battleship);
    assert.equal(battleship.layout?.slotPositions.length, battleship.slots.length);
    assert.equal(battleship.slots.length, 12);
    assert.equal(battleship.slots[0]?.type, "Engine");
    assert.equal(battleship.slots[0]?.required, true);
    assert.equal(battleship.slots[1]?.type, "ManeuverEngine");
    assert.equal(battleship.slots[1]?.required, false);
    const engine = battleship.layout?.slotPositions[0];
    const maneuver = battleship.layout?.slotPositions[1];
    assert.ok(engine && maneuver);
    assert.equal(maneuver.x, engine.x - 1);
    assert.equal(built.registry.parts.size, 291);
    const ids = new Set(built.registry.parts.keys());
    assert.equal(ids.size, 291);
    const gates = [...built.registry.parts.values()].filter(
      (part) => part.requiresPRT.length > 0 || part.bannedPRT.length > 0,
    );
    assert.deepEqual(
      gates.map((part) => part.id),
      ["settlers-delight"],
    );
    assert.equal(built.registry.costs.baseCost.length, 43);
    assert.equal(built.registry.costs.baseCost[0], 0);
    const sum = built.registry.costs.baseCost.slice(1).reduce((total, value) => total + value, 0);
    assert.equal(sum, 1_185_430);
    const ratio = sum / ORIGINAL_REFERENCE_SUM;
    assert.ok(Math.abs(ratio - 1.75) <= 0.001);
    const slots = assignSortNumbers(
      [...built.registry.components.values()].map((part) => ({
        path: part.relativePath,
        id: part.id,
        name: part.name,
        category: part.category,
        stats: part.stats,
      })),
    );
    for (const part of built.registry.components.values()) {
      assert.equal(part.sortNumber, slots.get(part.relativePath), part.id);
    }
    for (const field of ["energy", "weapons", "propulsion", "construction", "electronics", "biotechnology", "miniaturization", "planetary"] as const) {
      const levels: number[] = [...built.registry.byFieldLevel[field].keys()];
      const late = levels.filter((level) => level >= 30);
      assert.ok(levels.some((level) => level >= 40), field);
      assert.ok(late.length >= 6, field);
    }
  });

  it("lists the next five unlocks and the level each one needs", () => {
    assert.equal(built.ok, true);
    if (!built.ok) return;
    const profile = researchProfileFromRace(
      { prt: "JoAT", lrts: [], rates: [1, 1, 1, 1, 1, 1], tech: [0, 0, 0, 0, 0, 0], name: "New race" },
      built.registry.config,
    );
    assert.equal(profile.ok, true);
    if (!profile.ok) return;
    const state = initialResearchState({ config: built.registry.config, startingTech: profile.profile.startingTech });
    const view = researchView({ registry: built.registry, state, profile: profile.profile, resourcesPerTurn: 1000 });
    const energy = view.fields.find((field) => field.field === "energy");
    assert.ok(energy);
    assert.equal(energy.costRate, "normal");
    assert.equal(energy.costNote, null);
    assert.equal(energy.unlocks.length, 5);
    let previous = energy.level;
    for (const part of energy.unlocks) {
      assert.ok(part.level > energy.level);
      assert.ok(part.level >= previous);
      previous = part.level;
    }
  });

  it("names cheap and expensive rates and keeps generalized research at 50 and 10", () => {
    assert.equal(built.ok, true);
    if (!built.ok) return;
    const profile = researchProfileFromRace(
      {
        prt: "JoAT",
        lrts: ["GeneralizedResearch"],
        rates: [0, 2, 1, 1, 1, 1],
        tech: [0, 0, 0, 0, 0, 0],
        name: "Spread",
      },
      built.registry.config,
    );
    assert.equal(profile.ok, true);
    if (!profile.ok) return;
    const state = initialResearchState({
      config: built.registry.config,
      startingTech: profile.profile.startingTech,
      budgetPct: 100,
    });
    const view = researchView({ registry: built.registry, state, profile: profile.profile, resourcesPerTurn: 1000 });
    const energy = view.fields.find((field) => field.field === "energy");
    const weapons = view.fields.find((field) => field.field === "weapons");
    const planetary = view.fields.find((field) => field.field === "planetary");
    assert.equal(energy?.costRate, "cheap");
    assert.equal(energy?.costNote, "50% discount");
    assert.equal(weapons?.costRate, "expensive");
    assert.equal(weapons?.costNote, "75% increase");
    assert.equal(planetary?.costRate, "normal");
    assert.equal(planetary?.costNote, null);
    assert.equal(view.primaryLabel, "50%");
    assert.equal(view.otherLabel, "10%");
    assert.equal(view.projectedShares.energy, 500);
    assert.equal(view.projectedShares.weapons, 100);
  });

  it("allows more than 3 unlocks at one level", () => {
    assert.equal(built.ok, true);
    if (!built.ok) return;
    const crowded = [...built.registry.byFieldLevel.energy.entries()].find(([, ids]) => ids.length >= 3);
    assert.ok(crowded, "expected a crowded energy level");
    if (!crowded) return;
    const [level] = crowded;
    const used = new Set([...built.registry.parts.values()].flatMap((part) => part.constituents));
    const donor = [...built.registry.components.values()].find((part) => {
      const energy = part.techLevel.energy;
      const company = built.registry.byFieldLevel.energy.get(energy)?.length ?? 0;
      return part.constituents.length === 0 && !used.has(part.id) && energy !== level && (energy === 0 || company >= 2);
    });
    assert.ok(donor, "expected a component that can move onto that level");
    if (!donor) return;
    const next = mutate(files, (file) => {
      if (file.relativePath !== donor.relativePath) return file;
      const document = clone(file.document) as { techLevel: { energy: number } };
      document.techLevel.energy = level;
      return { ...file, document };
    });
    const result = buildLibrary(next);
    assert.equal(result.ok, true, result.ok ? "" : result.problems.join("\n"));
    if (!result.ok) return;
    assert.ok((result.registry.byFieldLevel.energy.get(level)?.length ?? 0) >= 4);
  });

  it("rejects a level above 42", () => {
    const next = mutate(files, (file) => {
      if (file.relativePath !== "components/engine/cinder-drive.json") return file;
      const document = clone(file.document) as { techLevel: { weapons: number } };
      document.techLevel.weapons = 43;
      return { ...file, document };
    });
    const result = buildLibrary(next);
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.match(result.problems.join("\n"), /43|<= 42|maximum/);
  });

  it("rejects a ram scoop without a size rule", () => {
    const next = mutate(files, (file) => {
      if (file.relativePath !== "components/engine/cinder-drive.json") return file;
      const document = clone(file.document) as {
        stats: { ramScoop?: boolean };
        minHullSizeRank?: number;
        allowedHulls?: string[];
      };
      document.stats.ramScoop = true;
      delete document.minHullSizeRank;
      document.allowedHulls = [];
      return { ...file, document };
    });
    const result = buildLibrary(next);
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.match(result.problems.join("\n"), /ram scoop/);
  });

  it("rejects a capital hull without a maneuver slot", () => {
    const next = mutate(files, (file) => {
      if (file.relativePath !== "hulls/battle-cruiser.json") return file;
      const document = clone(file.document) as {
        maneuverEngineSlot?: boolean;
        slots: { type: string; count: number }[];
      };
      document.maneuverEngineSlot = false;
      document.slots = document.slots.filter((slot) => slot.type !== "ManeuverEngine");
      return { ...file, document };
    });
    const result = buildLibrary(next);
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.match(result.problems.join("\n"), /ManeuverEngine|maneuverEngineSlot/);
  });

  it("rejects a missing constituent and a duplicate id", () => {
    const missing = mutate(files, (file) => {
      if (file.relativePath !== "components/combined/scout-suite.json") return file;
      const document = clone(file.document) as { constituents: string[] };
      document.constituents = [...document.constituents, "not-a-part"];
      return { ...file, document };
    });
    const missingResult = buildLibrary(missing);
    assert.equal(missingResult.ok, false);
    if (!missingResult.ok) assert.match(missingResult.problems.join("\n"), /unknown constituent/);

    const duplicate = [
      ...files,
      {
        relativePath: "components/engine/cinder-drive-copy.json",
        document: clone(files.find((file) => file.relativePath.endsWith("cinder-drive.json"))?.document),
      },
    ];
    const duplicateResult = buildLibrary(duplicate);
    assert.equal(duplicateResult.ok, false);
    if (!duplicateResult.ok) assert.match(duplicateResult.problems.join("\n"), /duplicate id cinder-drive|file name != id/);
  });

  it("accepts a new part file with no code change", () => {
    const source = files.find((file) => file.relativePath === "components/engine/cinder-drive.json");
    assert.ok(source);
    const document = clone(source.document) as { id: string; image: string };
    document.id = "ember-drive";
    document.image = "images/components/ember-drive.png";
    const result = buildLibrary([...files, { relativePath: "components/engine/ember-drive.json", document }]);
    assert.equal(result.ok, true, result.ok ? "" : result.problems.join("\n"));
    if (!result.ok) return;
    assert.equal(result.registry.componentCount, 251);
    assert.equal(result.registry.parts.has("ember-drive"), true);
  });

  it("reports a PRT gate on a non-engine and allows it when the policy is off", () => {
    const armor = files.find((file) => file.relativePath.startsWith("components/armor/"));
    assert.ok(armor);
    const withGate = mutate(files, (file) => {
      if (file.relativePath !== armor.relativePath) return file;
      const document = clone(file.document) as { requiresPRT: string[] };
      document.requiresPRT = ["HE"];
      return { ...file, document };
    });
    const blocked = buildLibrary(withGate);
    assert.equal(blocked.ok, false);
    if (!blocked.ok) assert.match(blocked.problems.join("\n"), /PRT gate on a non-engine/);

    const allowed = mutate(withGate, (file) => {
      if (file.relativePath !== "research.config.json") return file;
      const document = clone(file.document) as { policy: { prtGatesOnlyOnEngines: boolean } };
      document.policy.prtGatesOnlyOnEngines = false;
      return { ...file, document };
    });
    const open = buildLibrary(allowed);
    assert.equal(open.ok, true, open.ok ? "" : open.problems.join("\n"));
  });
});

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
  return files;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function mutate(files: readonly LibraryFile[], edit: (file: LibraryFile) => LibraryFile): LibraryFile[] {
  return files.map((file) => edit({ relativePath: file.relativePath, document: file.document }));
}
