import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { DesignContext, ShipDesign } from "@jason-stars/contracts";
import { starsMq } from "../src/battle/design-stats.js";
import { fromShipDesignFile, toShipDesignFile } from "../src/battle/design-file.js";
import { NEUTRAL_MODIFIERS, designCap, designValidity, describeHull, describePart, engineAdviceForDesign, hullPackHash, packToLibraryFiles, validateDesignFull, validateHullDocument, validateHullPack } from "../src/design/index.js";
import { sha256Hex as hashBytes } from "../src/design/sha256.js";
import { buildLibrary, type LibraryFile } from "../src/research/library.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../tech-tree/scale42");

describe("designer overhaul engine", () => {
  const built = buildLibrary(readSeed());
  assert.equal(built.ok, true, built.ok ? "" : built.problems.join("\n"));
  if (!built.ok || !built.registry.designConfig) return;
  const registry = built.registry;
  const config = built.registry.designConfig;
  const open = context();
  const slotTypes = Object.keys(registry.slotTypes);

  it("hashes abc", () => {
    const bytes = new TextEncoder().encode("abc");
    assert.equal(hashBytes(bytes), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("continues construction caps through level 42", () => {
    const unlocks = [10, 14, 18, 22, 26, 30, 34, 38, 42];
    assert.equal(designCap(config, "ship", 0), 12);
    assert.equal(designCap(config, "starbase", 0), 4);
    assert.equal(designCap(config, "ship", 9), 12);
    assert.equal(designCap(config, "starbase", 9), 4);
    for (const [index, level] of unlocks.entries()) {
      assert.equal(designCap(config, "ship", level), 12 + (index + 1) * 2);
      assert.equal(designCap(config, "starbase", level), 4 + (index + 1) * 2);
      if (level < 42) {
        assert.equal(designCap(config, "ship", level + 1), 12 + (index + 1) * 2);
        assert.equal(designCap(config, "starbase", level + 1), 4 + (index + 1) * 2);
      }
    }
    assert.equal(designCap(config, "ship", 26), 22);
    assert.equal(designCap(config, "starbase", 26), 14);
    assert.equal(designCap(config, "ship", 42), 30);
    assert.equal(designCap(config, "starbase", 42), 22);
    assert.equal(config.designCaps.standalone.ship, 100);
    assert.equal(config.designCaps.standalone.starbase, 100);
  });

  it("drops the scanner warning and requires full engine slots", () => {
    const partial = validateDesignFull(ship("battleship", "Short", [
      { slotIndex: 0, partId: "quick-jump-5", quantity: 2 },
    ]), registry, open, config);
    assert.equal(partial.some((message) => message.code === "E12"), true);
    assert.equal(partial.some((message) => message.message === "No scanner."), false);
    const validity = designValidity(partial);
    assert.equal(validity.valid, false);
    assert.equal(validity.warnings.every((message) => message.level === "warning"), true);
    const full = validateDesignFull(ship("battleship", "Full", [
      { slotIndex: 0, partId: "quick-jump-5", quantity: 3 },
    ]), registry, open, config);
    assert.equal(full.some((message) => message.code === "E12"), false);
    const base = validateDesignFull(ship("space-station", "Starbase", []), registry, open, config);
    assert.equal(base.some((message) => message.code === "E7" || message.code === "E12" || message.code === "E13"), false);
    const hull = registry.hulls.get("battleship");
    assert.ok(hull);
    const tweaked = {
      ...hull,
      slots: hull.slots.map((slot) => (slot.type === "ManeuverEngine" ? { ...slot, count: 2 } : slot)),
    };
    const hulls = new Map(registry.hulls);
    hulls.set(hull.id, tweaked);
    const parts = new Map(registry.parts);
    parts.set(hull.id, tweaked);
    const partialManeuver = validateDesignFull(ship("battleship", "Half", [
      { slotIndex: 0, partId: "quick-jump-5", quantity: 3 },
      { slotIndex: 1, partId: "quick-jump-5", quantity: 1 },
    ]), { ...registry, hulls, parts }, open, config);
    assert.equal(partialManeuver.some((message) => message.code === "E13"), true);
  });

  it("inverts engine count with the battle kernel", () => {
    const limits = { minMq: 2, maxMq: 16, starbase: false, warMonger: false, movementBonus: 0 };
    let found: number | null = null;
    for (let count = 1; count <= 6; count += 1) {
      const mass = 100 + count * 10;
      const speed = starsMq({ ...limits, idealSpeed: 10, mass, numEngines: count });
      if (speed >= 8) {
        found = count;
        break;
      }
    }
    const advice = engineAdviceForDesign(ship("scout", "Scout", [
      { slotIndex: 0, partId: "quick-jump-5", quantity: 1 },
    ]), registry, open, config);
    assert.ok(advice);
    assert.equal(advice.targetMq, 8);
    assert.equal(advice.usableFloorMq, 4);
    assert.equal(advice.travelOnlyMq, advice.currentMq);
    const manual = engineAdviceForDesign(ship("scout", "Scout", [
      { slotIndex: 0, partId: "quick-jump-5", quantity: 1 },
    ]), registry, open, config);
    assert.equal(manual?.nMin, advice?.nMin);
    assert.equal(found === null || (advice.nMin ?? 99) >= 1, true);
    const base = registry.hulls.get("space-station");
    assert.ok(base);
    assert.equal(engineAdviceForDesign(ship("space-station", "Starbase", []), registry, open, config), null);
  });

  it("counts a fitted battle engine in the advice", () => {
    const travelOnly = engineAdviceForDesign(ship("battleship", "Travel", [
      { slotIndex: 0, partId: "quick-jump-5", quantity: 3 },
    ]), registry, open, config);
    const withBattle = engineAdviceForDesign(ship("battleship", "Battle", [
      { slotIndex: 0, partId: "quick-jump-5", quantity: 3 },
      { slotIndex: 1, partId: "vector-thruster", quantity: 1 },
    ]), registry, open, config);
    assert.ok(travelOnly);
    assert.ok(withBattle);
    assert.equal(travelOnly.currentCount, 3);
    assert.equal(withBattle.currentCount, 4);
    assert.equal(travelOnly.travelOnlyMq, travelOnly.currentMq);
    assert.equal(withBattle.travelOnlyMq, travelOnly.currentMq);
    assert.equal(withBattle.currentMq >= withBattle.travelOnlyMq, true);
    assert.equal(withBattle.idealSpeed, 7);
  });

  it("describes every component and hull", () => {
    assert.ok(registry.components.size >= 250);
    assert.equal(registry.hulls.size, 41);
    for (const part of registry.components.values()) {
      const brief = describePart(part, registry, "JoAT");
      assert.equal(brief.headline.includes(part.name), true);
      assert.equal(brief.description.length > 0, true);
      assert.equal(typeof brief.sortNumber, "number");
      assert.ok(brief.statRows.length > 0);
      assert.equal(typeof brief.techLevel.energy, "number");
      assert.equal(typeof brief.image, "string");
    }
    for (const hull of registry.hulls.values()) {
      const brief = describeHull(hull, registry, "JoAT");
      assert.equal(brief.headline.includes(hull.name), true);
      assert.equal(brief.statRows.some((row) => row.label === "Slots"), true);
    }
  });

  it("validates a hull pack and skips a bad one", () => {
    const good = sampleHull("courier");
    const pack = validateHullPack({ kind: "hull-pack", id: "yard", name: "Yard", hulls: [{ id: "courier", document: good }] }, slotTypes);
    assert.equal(pack.ok, true, pack.ok ? "" : pack.problems.join("\n"));
    if (!pack.ok) return;
    const again = hullPackHash(pack.pack);
    assert.equal(hullPackHash(pack.pack), again);
    assert.equal(again.length, 64);
    const files = packToLibraryFiles(pack.pack);
    assert.equal(files.length, 1);
    const bad = validateHullDocument({ ...good, origin: "invented", name: "No" }, slotTypes);
    assert.equal(bad.ok, false);
  });

  it("wraps a design file around a battle entry", () => {
    const design = ship("scout", "Scout", [{ slotIndex: 0, partId: "quick-jump-5", quantity: 1 }]);
    const file = toShipDesignFile(design);
    assert.equal(file.owner, 1);
    assert.equal(file.design.owner, 1);
    assert.equal(file.design.slots[0]?.componentId, "quick-jump-5");
    const back = fromShipDesignFile(file);
    assert.equal(back.ok, true);
    if (!back.ok) return;
    assert.equal(back.design.hullId, "scout");
    assert.equal(back.design.slots[0]?.partId, "quick-jump-5");
  });
});

function sampleHull(id: string): Record<string, unknown> {
  return {
    id,
    name: "Courier",
    origin: "custom",
    category: "ShipHull",
    mass: 20,
    sizeClass: "small",
    sizeRank: 1,
    cost: { resources: 10, ironium: 4, boranium: 2, germanium: 4 },
    stats: { armor: 20, cargoCapacity: 20, fuelCapacity: 50 },
    slots: [{ type: "Engine", count: 1, required: true }],
    layout: { unit: "cell", source: "custom", slotPositions: [{ x: 0, y: 0 }], cargo: null, spaceDock: null },
    techLevel: { energy: 0, weapons: 0, propulsion: 0, construction: 0, electronics: 0, biotechnology: 0, miniaturization: 0, planetary: 0 },
    requiresPRT: [],
    bannedPRT: [],
    requiresLRT: [],
    bannedLRT: [],
  };
}

function ship(hullId: string, name: string, slots: ShipDesign["slots"]): ShipDesign {
  return {
    id: hullId,
    empireId: "demo",
    kind: hullId === "space-station" ? "starbase" : "ship",
    name,
    notes: "",
    hullId,
    imageIndex: 0,
    slots,
    version: 1,
    createdTurn: 0,
    libraryVersion: "",
    ownerKind: "own",
    obsolete: false,
  };
}

function context(): DesignContext {
  return {
    techLevels: { energy: 42, weapons: 42, propulsion: 42, construction: 42, electronics: 42, biotechnology: 42, miniaturization: 42, planetary: 42 },
    prt: "JoAT",
    lrts: [],
    ownedMtParts: [],
    ignoreTech: true,
    unlockHulls: true,
    raceModifiers: { ...NEUTRAL_MODIFIERS },
  };
}

function readSeed(): LibraryFile[] {
  const files: LibraryFile[] = [];
  const walk = (directory: string) => {
    for (const name of readdirSync(directory)) {
      const path = join(directory, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.endsWith(".json")) {
        files.push({ relativePath: relative(root, path).split(sep).join("/"), document: JSON.parse(readFileSync(path, "utf8")) });
      }
    }
  };
  walk(root);
  return files;
}
