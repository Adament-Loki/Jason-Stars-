import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { PlayerState } from "@jason-stars/contracts";
import { LRTS, PRTS, PRTS_BY_ID } from "../src/race/data.js";
import * as rules from "../src/game/race-rules.js";
import { RACE_RULE_COVERAGE } from "../src/game/race-rules.js";

const economy = {
  ilDefenseCostFactor: 0.6,
  ilWeaponsCostFactor: 1.25,
  ilStarbaseGrowthBonus: 0.1,
  arHabFloor: 30,
  ilRepairFactor: 2,
} as Parameters<typeof rules.defenseCostFactor>[1];

describe("race rules", () => {
  it("covers every PRT package item and every LRT", () => {
    const expected = generatedIds();
    const covered = RACE_RULE_COVERAGE.map((row) => row.id);
    assert.deepEqual([...covered].sort(), [...expected].sort());
    for (const row of RACE_RULE_COVERAGE) {
      assert.equal(typeof (rules as Record<string, unknown>)[row.hook], "function", row.id);
      assert.ok(row.note.length > 0, row.id);
      if (row.effect === "none") assert.match(row.note, /no /i);
    }
  });

  it("turns each covered hook on for the matching race and off otherwise", () => {
    const plain = seat("JoAT");
    const he = seat("HE");
    const ar = seat("AR");
    const il = seat("IL", ["AdvancedStarbases", "AdvancedTerraforming"]);
    const wm = seat("WM");
    assert.equal(rules.heMiniColony(he), true);
    assert.equal(rules.heMiniColony(plain), false);
    assert.equal(rules.heGrowth(he), true);
    assert.equal(rules.heResistanceCost(he), true);
    assert.equal(rules.livesOnStarbases(ar), true);
    assert.equal(rules.buildsInstallations(ar), false);
    assert.equal(rules.remoteMinesOwnWorlds(ar), true);
    assert.equal(rules.resourceHabFloor(ar, economy), 30);
    assert.equal(rules.joatBuiltInPen(plain), true);
    assert.equal(rules.joatPopulation(plain), true);
    assert.equal(rules.secondPlanet(plain), true);
    assert.equal(rules.secondPlanet(wm), true);
    assert.equal(rules.secondPlanet(he), false);
    assert.equal(rules.joatStartingGates(plain), true);
    assert.equal(rules.joatGateScan(plain), true);
    assert.equal(rules.joatLowerGateDeath(plain), true);
    assert.equal(rules.shipsVanishInVoid(plain), false);
    assert.equal(rules.shipsVanishInVoid(he), true);
    assert.equal(rules.joatRemoteDetonate(seat("JoAT", ["AdvancedMinefields"])), true);
    assert.equal(rules.canGateCargo(plain), true);
    assert.equal(rules.canGateCargo(he), false);
    assert.equal(rules.ilHardToAttack(il), true);
    assert.equal(rules.ilShipsHealFaster(il), true);
    assert.equal(rules.ilRepairFactor(il, economy), 2);
    assert.equal(rules.ilRepairFactor(plain, economy), 1);
    assert.equal(rules.ilSpeedTrapMines(il), true);
    assert.equal(rules.ilHybridArmour(il), true);
    assert.equal(rules.defenseCostFactor(il, economy), 0.6);
    assert.equal(rules.weaponsResearchFactor(il, economy), 1.25);
    assert.equal(rules.ilReproduces(il), true);
    assert.equal(rules.terraformCostFactor(il, 0.7, 0.5), 0.35);
    assert.equal(rules.ilEnvironmentRoll(il), true);
    assert.equal(rules.starbaseGrowthBonus(il, economy), 0.1);
    assert.equal(rules.ilTransportResources(il), true);
    assert.equal(rules.orbitalTerraformAnyWorld(il), true);
    assert.equal(rules.wmColonistsAttack(wm), true);
    assert.equal(rules.wmCombatMovement(wm), true);
    assert.equal(rules.wmWeaponResources(wm), true);
    assert.equal(rules.basicDefensesOnly(wm), true);
    assert.equal(rules.builtInShipCloak(wm, 70), 70);
    assert.equal(rules.cargoReducesCloak(wm), false);
    assert.equal(rules.seesThroughCargo(wm), true);
    assert.equal(rules.mineSafeWarpBonus(wm), 1);
    assert.equal(rules.advancedMinefields(seat("WM", ["AdvancedMinefields"])), false);
    assert.equal(rules.wmStartingAccelerator(wm), true);
    assert.equal(rules.packetPenScan(wm), true);
    assert.equal(rules.improvedFuelEfficiency(seat("JoAT", ["ImprovedFuelEfficiency"])), true);
    assert.equal(rules.noRamScoopEngines(seat("JoAT", ["NoRamScoopEngines"])), true);
    assert.equal(rules.advancedTerraforming(seat("JoAT", ["AdvancedTerraforming"])), true);
    assert.equal(rules.cheapEngines(seat("JoAT", ["CheapEngines"])), true);
    assert.equal(rules.advancedRemoteMining(seat("JoAT", ["AdvancedRemoteMining"])), true);
    assert.equal(rules.onlyBasicRemoteMining(seat("JoAT", ["OnlyBasicRemoteMining"])), true);
    assert.equal(rules.advancedStarbases(il), true);
    assert.equal(rules.starbaseBuiltInCloak(il), true);
    assert.equal(rules.noPenetratingSensors(seat("JoAT", ["NoPenetratingSensors"])), true);
    assert.equal(rules.generalizedResearch(seat("JoAT", ["GeneralizedResearch"])), true);
    assert.equal(rules.ultimateRecycling(seat("JoAT", ["UltimateRecycling"])), true);
    assert.equal(rules.bleedingEdgeTechnology(seat("JoAT", ["BleedingEdgeTechnology"])), true);
    assert.equal(rules.researchSlowTech(seat("JoAT", ["BleedingEdgeTechnology"]), false), true);
    assert.equal(rules.canAlchemy(seat("JoAT", ["MineralAlchemy"])), true);
    assert.equal(rules.regeneratingShields(seat("JoAT", ["RegeneratingShields"])), true);
    assert.equal(rules.advancedMinefields(seat("JoAT", ["AdvancedMinefields"])), true);
    assert.equal(rules.noConventionalBombs(seat("JoAT", ["NoConventionalBombs"])), true);
    assert.equal(rules.noCapitalShipMissiles(seat("JoAT", ["NoCapitalShipMissiles"])), true);
    assert.equal(rules.advancedCapitalShips(seat("JoAT", ["AdvancedCapitalShips"])), true);
    assert.equal(rules.improvedFuelEfficiency(plain), false);
    assert.equal(rules.cheapEngines(plain), false);
    assert.equal(rules.canAlchemy(plain), false);
  });

  it("keeps turn steps from reading race.prt or race.lrts directly", () => {
    const dir = join(dirname(fileURLToPath(import.meta.url)), "../src/game/steps");
    for (const path of walk(dir)) {
      if (!path.endsWith(".ts")) continue;
      const source = readFileSync(path, "utf8");
      assert.equal(source.includes("race.prt"), false, path);
      assert.equal(source.includes("race.lrts"), false, path);
    }
  });
});

function generatedIds(): string[] {
  const ids: string[] = [];
  for (const prt of PRTS) {
    for (const ability of PRTS_BY_ID[prt].abilities) ids.push(`${prt}:${ability.name}`);
  }
  for (const lrt of LRTS) ids.push(lrt.id);
  return ids;
}

function seat(prt: string, lrts: string[] = []): PlayerState {
  return { race: { prt, lrts, ge: false } } as unknown as PlayerState;
}

function walk(directory: string): string[] {
  const files: string[] = [];
  for (const name of readdirSync(directory)) {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) files.push(...walk(path));
    else files.push(path);
  }
  return files;
}
