import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { DesignContext, ShipDesign } from "@jason-stars/contracts";
import { NEUTRAL_MODIFIERS, upgradeCost } from "../src/design/index.js";
import { buildLibrary, type LibraryFile } from "../src/research/library.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../tech-tree/scale42");

describe("starbase upgrade cost", () => {
  const built = buildLibrary(readSeed());
  assert.equal(built.ok, true, built.ok ? "" : built.problems.join("\n"));
  if (!built.ok || !built.registry.designConfig) return;
  const registry = built.registry;
  const config = built.registry.designConfig;
  const ctx = context();

  it("charges nothing for the same hull and the same parts", () => {
    const design = starbase("space-station", []);
    const result = upgradeCost(design, { ...design, id: "other" }, registry, ctx, config);
    assert.equal(result.ok, true);
    if (result.ok) assert.deepEqual(result.cost, { resources: 0, ironium: 0, boranium: 0, germanium: 0 });
  });

  it("rejects a missing hull or part", () => {
    const missingHull = upgradeCost(starbase("not-a-station", []), starbase("space-station", []), registry, ctx, config);
    assert.equal(missingHull.ok, false);
    const missingPart = upgradeCost(starbase("space-station", [{ slotIndex: 1, partId: "pew-pew", quantity: 1 }]), starbase("space-station", []), registry, ctx, config);
    assert.equal(missingPart.ok, false);
  });

  it("does not refund parts that leave the design", () => {
    const laser = registry.parts.get("laser");
    assert.ok(laser);
    const result = upgradeCost(
      starbase("space-station", [{ slotIndex: 1, partId: "laser", quantity: 1 }]),
      starbase("space-station", []),
      registry,
      ctx,
      config,
    );
    assert.equal(result.ok, true);
    if (result.ok) assert.deepEqual(result.cost, { resources: 0, ironium: 0, boranium: 0, germanium: 0 });
  });

  it("charges the reduced component price when only parts are added", () => {
    const laser = registry.parts.get("laser");
    assert.ok(laser);
    const result = upgradeCost(starbase("space-station", []), starbase("space-station", [{ slotIndex: 1, partId: "laser", quantity: 2 }]), registry, ctx, config);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.cost.resources, Math.ceil(laser.cost.resources * 2 * config.starbaseComponentCostFactor));
    assert.equal(result.cost.ironium, Math.ceil(laser.cost.ironium * 2 * config.starbaseComponentCostFactor));
  });

  it("charges the new hull minus half the old hull", () => {
    const fort = registry.hulls.get("orbital-fort");
    const station = registry.hulls.get("space-station");
    assert.ok(fort && station);
    const result = upgradeCost(starbase("orbital-fort", []), starbase("space-station", []), registry, ctx, config);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.cost.resources, Math.max(0, Math.ceil(station.cost.resources - fort.cost.resources * config.starbaseHullRefundFactor)));
    assert.equal(result.cost.ironium, Math.max(0, Math.ceil(station.cost.ironium - fort.cost.ironium * config.starbaseHullRefundFactor)));
    assert.equal(result.cost.germanium, Math.max(0, Math.ceil(station.cost.germanium - fort.cost.germanium * config.starbaseHullRefundFactor)));
  });

  it("applies the race starbase cost factor after the rebate", () => {
    const laser = registry.parts.get("laser");
    assert.ok(laser);
    const priced = upgradeCost(
      starbase("space-station", []),
      starbase("space-station", [{ slotIndex: 1, partId: "laser", quantity: 1 }]),
      registry,
      { ...ctx, raceModifiers: { ...NEUTRAL_MODIFIERS, starbaseCostFactor: 0.8 } },
      config,
    );
    assert.equal(priced.ok, true);
    if (!priced.ok) return;
    assert.equal(priced.cost.resources, Math.ceil(laser.cost.resources * config.starbaseComponentCostFactor * 0.8));
  });
});

function starbase(hullId: string, slots: ShipDesign["slots"]): ShipDesign {
  return {
    id: hullId,
    empireId: "demo",
    kind: "starbase",
    name: hullId,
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
    techLevels: {
      energy: 0,
      weapons: 0,
      propulsion: 0,
      construction: 0,
      electronics: 0,
      biotechnology: 0,
      miniaturization: 0,
      planetary: 0,
    },
    prt: "JoAT",
    lrts: [],
    ownedMtParts: [],
    raceModifiers: { ...NEUTRAL_MODIFIERS },
  };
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
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    return statSync(path).isDirectory() ? walk(path) : path.endsWith(".json") ? [path] : [];
  });
}
