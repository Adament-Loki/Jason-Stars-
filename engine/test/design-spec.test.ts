import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { DesignContext, ShipDesign } from "@jason-stars/contracts";
import { battleSpeed } from "../src/research/fitting.js";
import { buildLibrary, type LibraryFile, type TechRegistry } from "../src/research/library.js";
import { NEUTRAL_MODIFIERS, addPart, cloakPercentFromUnits, computeDesignSpec, designCost, fourthRoot, removePart, setQuantity, starsMovement, validateDesignFull } from "../src/design/index.js";
import type { DesignConfig } from "../src/design/config.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../tech-tree/scale42");

describe("design spec", () => {
  const built = buildLibrary(readSeed());
  assert.equal(built.ok, true, built.ok ? "" : built.problems.join("\n"));
  if (!built.ok || !built.registry.designConfig) return;
  const registry = built.registry;
  const config = built.registry.designConfig;
  const open = context();

  it("adds hull and part mass, armor, and fuel", () => {
    // Scout 8 kt + 20 armor + 50 fuel; Quick Jump 5 is 4 kt; Bat Scanner is 2 kt.
    const spec = computeDesignSpec(ship("scout", "Scout", [
      { slotIndex: 0, partId: "quick-jump-5", quantity: 1 },
      { slotIndex: 1, partId: "bat-scanner", quantity: 1 },
    ]), registry, open, config);
    assert.equal(spec.mass, 14);
    assert.equal(spec.armor, 20);
    assert.equal(spec.fuelCapacity, 50);
  });

  it("halves non-orbital starbase parts and ceils once", () => {
    // Space Station resources 600, laser 5 × 16 × 0.5 = 40, mass driver 70 × 1.
    // 600 + 40 + 70 = 710. Boranium: 80 + 6 × 16 × 0.5 + 20 = 148.
    const station = registry.hulls.get("space-station");
    assert.ok(station);
    const weapon = station.slots.findIndex((slot) => slot.type === "Weapon");
    const orbital = station.slots.findIndex((slot) => slot.type === "OrbitalElectrical");
    const spec = computeDesignSpec(ship("space-station", "Starbase", [
      { slotIndex: weapon, partId: "laser", quantity: 16 },
      { slotIndex: orbital, partId: "mass-driver-5", quantity: 1 },
    ], "starbase"), registry, open, config);
    assert.equal(spec.cost.resources, 710);
    assert.equal(spec.cost.boranium, 148);
    assert.equal(spec.cost.ironium, 144);
    assert.equal(spec.cost.germanium, 270);
  });

  it("discounts at 4% per miniaturization level before the final ceil", () => {
    const design = ship("scout", "Scout", [{ slotIndex: 0, partId: "quick-jump-5", quantity: 1 }]);
    const plain = designCost(registry.hulls.get("scout")!, [{ part: registry.parts.get("quick-jump-5")!, quantity: 1 }], open, registry, config);
    const cheap = designCost(registry.hulls.get("scout")!, [{ part: registry.parts.get("quick-jump-5")!, quantity: 1 }], context({ miniaturization: 10 }), registry, config);
    // Level 10 discount is min(0.75, 0.04 × 10) = 0.4, so the raw cost is 0.6 of the list sum.
    assert.equal(cheap.raw.resources / plain.raw.resources, 0.6);
    const spec = computeDesignSpec(design, registry, context({ miniaturization: 10 }), config);
    assert.equal(spec.cost.resources, Math.ceil(plain.raw.resources * 0.6));
  });

  it("stacks jammers, computers, and capacitors the craig-stars way", () => {
    // 3 × 10%: 1 − 0.9³ = 0.271. 2 × 10% + 1 × 20%: 1 − 0.9² × 0.8 = 0.352.
    const three = specOf(registry, config, "battleship", [
      { slotIndex: 10, partId: "jammer-10", quantity: 3 },
    ]);
    assert.equal(three.jammer, 0.271);
    const mixed = specOf(registry, config, "battleship", [
      { slotIndex: 10, partId: "jammer-10", quantity: 2 },
      { slotIndex: 11, partId: "jammer-20", quantity: 1 },
    ]);
    assert.equal(mixed.jammer, 0.352);
    // 3 × 70%: 1 − 0.3³ = 0.973, capped at 0.95.
    const capped = specOf(registry, config, "battleship", [
      { slotIndex: 10, partId: "quantum-jammer-70", quantity: 3 },
    ]);
    assert.equal(capped.jammer, 0.95);
    // Starbase multiplies the same 0.271 by 0.75 → 0.20325, rounded to 4 dp.
    const base = registry.hulls.get("space-station");
    assert.ok(base);
    const electrical = base.slots.findIndex((slot) => slot.type === "Electrical");
    const starbase = specOf(registry, config, "space-station", [
      { slotIndex: electrical, partId: "jammer-10", quantity: 3 },
    ], "starbase");
    assert.equal(starbase.jammer, 0.2033);
    // 3 × 30% computers: 1 − 0.7³ = 0.657. 3 × 20% capacitors: 1.2³ = 1.728.
    const computers = specOf(registry, config, "battleship", [
      { slotIndex: 10, partId: "battle-super-computer", quantity: 3 },
    ]);
    assert.equal(computers.torpedoBonus, 0.657);
    const capacitors = specOf(registry, config, "battleship", [
      { slotIndex: 10, partId: "flux-capacitor", quantity: 3 },
    ]);
    assert.equal(capacitors.beamBonus, 1.728);
  });

  it("turns cloak units into the piecewise percent", () => {
    // 70 → ceil(70/2) = 35. 300 → 50 + (300−100)/8 = 75.
    assert.equal(cloakPercentFromUnits(70), 35);
    assert.equal(cloakPercentFromUnits(300), 75);
    const empty = specOf(registry, config, "scout", [
      { slotIndex: 2, partId: "stealth-cloak", quantity: 1 },
    ]);
    assert.equal(empty.cloakPercent, 35);
    assert.equal(empty.cloakFullPercent, 35);
    // Medium freighter 60 + cloak 2 + Quick Jump 4 = 66 kt, cargo 210.
    // round(70 × 66/276) = 17 units → ceil(17/2) = 9%.
    const loaded = specOf(registry, config, "medium-freighter", [
      { slotIndex: 0, partId: "quick-jump-5", quantity: 1 },
      { slotIndex: 1, partId: "stealth-cloak", quantity: 1 },
    ]);
    assert.equal(loaded.cloakFullPercent, 9);
  });

  it("uses the integer fourth root for scanners", () => {
    // (2×100⁴ + 60⁴) = 212,960,000. floor(sqrt(floor(sqrt))) = 120.
    assert.equal(fourthRoot([100, 100, 60]), 120);
  });

  it("matches both movement models", () => {
    // ideal 9, mass 140, one engine: floor(floor(140/70)/1) = 2, so 9 − 2 − 2 = 5.
    assert.equal(starsMovement({
      idealSpeed: 9,
      mass: 140,
      travelEngines: 1,
      movementBonus: 0,
      maneuverBonus: 0,
      config,
    }), 5);
    const hull = registry.hulls.get("scout");
    const engine = registry.parts.get("quick-jump-5");
    assert.ok(hull && engine);
    const spec = specOf(registry, config, "scout", [{ slotIndex: 0, partId: "quick-jump-5", quantity: 1 }]);
    assert.equal(spec.movement, battleSpeed(hull, [engine], registry.config));
  });

  it("rates a scout laser from the craig-stars formula", () => {
    // Speed 3 maps to 2 + (3−1)×8/7 = 30/7. Laser 10 × (1+3)/4 = 10.
    // 10 + 10 × ((30/7) − 6) / 10 = 58/7, which rounds to 8.
    const spec = specOf(registry, config, "scout", [
      { slotIndex: 0, partId: "quick-jump-5", quantity: 1 },
      { slotIndex: 2, partId: "laser", quantity: 1 },
    ]);
    assert.equal(spec.rating, 8);
  });

  it("is pure", () => {
    const design = ship("scout", "Scout", [{ slotIndex: 0, partId: "quick-jump-5", quantity: 1 }]);
    assert.deepEqual(computeDesignSpec(design, registry, open, config), computeDesignSpec(design, registry, open, config));
  });

  it("reports every validation code", () => {
    const low = validateDesignFull(ship("nova-host", "Nope", []), registry, open, config);
    assert.equal(low.some((message) => message.code === "E1"), true);

    const mt = validateDesignFull(ship("battleship", "Bastion", [
      { slotIndex: 3, partId: "aegis-bastion", quantity: 1 },
    ]), registry, open, config);
    assert.equal(mt.some((message) => message.code === "E2" && message.message === "Mystery Trader only"), true);

    const wm = validateDesignFull(ship("battleship", "Cutter", [
      { slotIndex: 4, partId: "nova-cutter", quantity: 1 },
    ]), registry, context({ weapons: 31 }, "WM"), config);
    const joat = validateDesignFull(ship("battleship", "Cutter", [
      { slotIndex: 4, partId: "nova-cutter", quantity: 1 },
    ]), registry, context({ weapons: 31 }, "JoAT"), config);
    assert.equal(wm.some((message) => message.code === "E2"), false);
    assert.equal(joat.some((message) => message.code === "E2"), true);

    const maneuver = validateDesignFull(ship("battleship", "Wrong", [
      { slotIndex: 0, partId: "vector-thruster", quantity: 1 },
    ]), registry, open, config);
    assert.equal(maneuver.some((message) => message.code === "E3"), true);

    const scoop = validateDesignFull(ship("frigate", "Scoop", [
      { slotIndex: 0, partId: "radiating-hydro-ram-scoop", quantity: 1 },
    ]), registry, open, config);
    assert.equal(scoop.some((message) => message.code === "E4"), true);
    const delight = validateDesignFull(ship("scout", "Delight", [
      { slotIndex: 0, partId: "settlers-delight", quantity: 1 },
    ]), registry, context({}, "HE"), config);
    assert.equal(delight.some((message) => message.code === "E4"), true);

    const over = validateDesignFull(ship("scout", "Over", [
      { slotIndex: 0, partId: "quick-jump-5", quantity: 2 },
    ]), registry, open, config);
    assert.equal(over.some((message) => message.code === "E5"), true);

    const short = validateDesignFull(ship("battleship", "Short", [
      { slotIndex: 0, partId: "quick-jump-5", quantity: 2 },
    ]), registry, open, config);
    assert.equal(short.some((message) => message.message === "Engine slot needs 3 (has 2)."), true);

    const bare = validateDesignFull(ship("scout", "Bare", []), registry, open, config);
    assert.equal(bare.some((message) => message.code === "E7"), true);
    assert.equal(validateDesignFull(ship("scout", "  ", []), registry, open, config).some((message) => message.code === "E8"), true);
    assert.equal(validateDesignFull(ship("scout", "Scout", []), registry, open, config, { siblingNames: ["scout"] }).some((message) => message.code === "E8"), true);
    assert.equal(validateDesignFull(ship("scout", "Scout", []), registry, open, config, { limitReached: true }).some((message) => message.code === "E9"), true);

    const cloak = validateDesignFull(ship("scout", "Cloak", [
      { slotIndex: 2, partId: "transport-cloaking", quantity: 1 },
    ]), registry, open, config);
    assert.equal(cloak.some((message) => message.code === "E10"), true);
    assert.equal(validateDesignFull(ship("scout", "Locked", []), registry, open, config, { locked: true }).some((message) => message.code === "E11"), true);

    const mixedWarp = validateDesignFull(ship("galleon", "Mixed", enginePair(registry)), registry, open, config);
    assert.equal(mixedWarp.some((message) => message.code === "W1"), true);
    const noManeuver = validateDesignFull(ship("battleship", "Hull", [
      { slotIndex: 0, partId: "quick-jump-5", quantity: 3 },
    ]), registry, open, config);
    assert.equal(noManeuver.some((message) => message.code === "W2"), true);
    const cargoScoop = validateDesignFull(ship("small-freighter", "Hauler", [
      { slotIndex: 0, partId: "radiating-hydro-ram-scoop", quantity: 1 },
    ]), registry, open, config);
    assert.equal(cargoScoop.some((message) => message.code === "E4"), false);
    const cruiserScoop = validateDesignFull(ship("cruiser", "Blocked", [
      { slotIndex: 0, partId: "radiating-hydro-ram-scoop", quantity: 1 },
    ]), registry, open, config);
    assert.equal(cruiserScoop.some((message) => message.code === "E4"), true);
    const capitalScoop = validateDesignFull(ship("battleship", "Scoop", [
      { slotIndex: 0, partId: "radiating-hydro-ram-scoop", quantity: 3 },
    ]), registry, open, config);
    assert.equal(capitalScoop.some((message) => message.message === "A capital ship with a ram scoop needs a conventional engine in the battle slot."), true);
    const capitalBattle = validateDesignFull(ship("battleship", "Scoop", [
      { slotIndex: 0, partId: "radiating-hydro-ram-scoop", quantity: 3 },
      { slotIndex: 1, partId: "quick-jump-5", quantity: 1 },
    ]), registry, open, config);
    assert.equal(capitalBattle.some((message) => message.message.includes("battle slot")), false);
    const noScan = validateDesignFull(ship("fuel-transport", "Tanker", [
      { slotIndex: 0, partId: "quick-jump-5", quantity: 1 },
    ]), registry, open, config);
    assert.equal(noScan.some((message) => message.message === "No scanner."), false);
    const armed = validateDesignFull(ship("scout", "Armed", [
      { slotIndex: 0, partId: "quick-jump-5", quantity: 1 },
      { slotIndex: 2, partId: "laser", quantity: 1 },
    ]), registry, open, config);
    assert.equal(armed.some((message) => message.code === "W4"), true);
    const stale = validateDesignFull(ship("scout", "Stale", []), registry, open, config);
    const rewritten = { ...stale[0] ? ship("scout", "Stale", []) : ship("scout", "Stale", []), libraryVersion: "old" };
    assert.equal(validateDesignFull(rewritten, registry, open, config).some((message) => message.code === "W5"), true);
  });

  it("edits a slot without touching the other slots", () => {
    const design = ship("scout", "Scout", [{ slotIndex: 0, partId: "quick-jump-5", quantity: 1 }]);
    const added = addPart(design, 2, "laser", 1);
    assert.equal(added.slots.length, 2);
    const cleared = removePart(setQuantity(added, 2, "laser", 1), 2, 1);
    assert.deepEqual(cleared.slots, design.slots);
  });
});

function specOf(
  registry: TechRegistry,
  config: DesignConfig,
  hullId: string,
  slots: ShipDesign["slots"],
  kind: ShipDesign["kind"] = "ship",
) {
  return computeDesignSpec(ship(hullId, hullId, slots, kind), registry, context(), config);
}

function ship(hullId: string, name: string, slots: ShipDesign["slots"], kind: ShipDesign["kind"] = "ship"): ShipDesign {
  return {
    id: "design-1",
    empireId: "demo",
    kind,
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

function context(overrides: Partial<DesignContext["techLevels"]> = {}, prt = "JoAT"): DesignContext {
  return {
    techLevels: {
      energy: 42,
      weapons: 42,
      propulsion: 42,
      construction: 42,
      electronics: 42,
      biotechnology: 42,
      miniaturization: 0,
      planetary: 42,
      ...overrides,
    },
    prt,
    lrts: [],
    ownedMtParts: [],
    raceModifiers: { ...NEUTRAL_MODIFIERS },
  };
}

function enginePair(registry: TechRegistry): ShipDesign["slots"] {
  const hull = registry.hulls.get("galleon");
  const first = hull?.slots.findIndex((slot) => slot.type === "Engine") ?? 0;
  const drives = [...registry.components.values()].filter((part) => part.engineRole === "travel" && part.id !== "settlers-delight");
  const speed = (part: { stats: Readonly<Record<string, unknown>> } | undefined) =>
    typeof part?.stats.maxSafeSpeed === "number" ? part.stats.maxSafeSpeed : 0;
  const slow = drives.find((part) => speed(part) === 5) ?? drives[0];
  const fast = drives.find((part) => speed(part) > speed(slow));
  return [
    { slotIndex: first, partId: slow?.id ?? "quick-jump-5", quantity: 1 },
    { slotIndex: first + 1, partId: fast?.id ?? "trans-galactic-drive", quantity: 1 },
  ];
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
