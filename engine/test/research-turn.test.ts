import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  applyResearchTurn,
  emptyLevels,
  evenAllocation,
  FIELDS,
  initialResearchState,
  levelCost,
  normalizedGrWeights,
  parseCostTable,
  parseResearchConfig,
  planResearchSpend,
  researchPool,
  sumLevels,
  type Field,
  type ResearchState,
} from "../src/research/index.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../tech-tree/scale42");
const costs = parsedCosts();
const config = parsedConfig();
const normal = factorMap(config.costFactors.normal);

describe("research cost", () => {
  it("matches the published level costs", () => {
    assert.equal(costs.baseCost.length, 43);
    assert.equal(costs.baseCost[0], 0);
    const sum = costs.baseCost.slice(1).reduce((total, value) => total + value, 0);
    assert.equal(sum, 1_185_430);
    const price = (totalLevels: number, factor: number, slowTech = false) =>
      levelCost({ costs, config, nextLevel: 1, totalLevels, factor, slowTech });
    assert.equal(price(0, config.costFactors.normal), 50);
    assert.equal(price(0, config.costFactors.cheap), 25);
    assert.equal(price(0, config.costFactors.expensive), 88);
    assert.equal(price(10, config.costFactors.normal), 150);
    assert.equal(price(0, config.costFactors.normal, true), 100);
    assert.equal(price(0, config.costFactors.normal), price(0, config.costFactors.normal));
    assert.notEqual(price(0, config.costFactors.normal), price(3, config.costFactors.normal));
  });

  it("prices one field from 0 to 42 at 1194040", () => {
    const levels = emptyLevels();
    let spent = 0;
    for (let next = 1; next <= 42; next += 1) {
      spent += levelCost({
        costs,
        config,
        nextLevel: next,
        totalLevels: sumLevels(levels),
        factor: config.costFactors.normal,
        slowTech: false,
      });
      levels.energy = next;
    }
    assert.equal(spent, 1_194_040);
  });
});

describe("research turn", () => {
  it("splits a budget with the largest remainder and carries progress", () => {
    assert.equal(researchPool(1000, 15), 150);
    assert.equal(researchPool(1000, 0), 0);
    const allocation = evenAllocation();
    assert.equal(sumShares(allocation), 100);
    let turned = applyResearchTurn(turn(initialResearchState({ config, allocation: allIn("energy"), budgetPct: 100 }), 40));
    assert.equal(turned.state.level.energy, 0);
    assert.equal(turned.state.progress.energy, 40);
    turned = applyResearchTurn(turn(turned.state, 40));
    assert.equal(turned.state.level.energy, 1);
    assert.equal(turned.state.progress.energy, 30);
    const quiet = applyResearchTurn(turn(turned.state, 0));
    assert.equal(quiet.state.level.energy, 1);
    assert.equal(quiet.state.progress.energy, 30);
    assert.equal(quiet.spent, 0);
  });

  it("buys several levels in one turn and keeps progress when the split changes", () => {
    const turned = applyResearchTurn(
      turn(initialResearchState({ config, allocation: allIn("energy"), budgetPct: 100 }), 260),
    );
    assert.equal(turned.state.level.energy, 3);
    assert.equal(turned.state.progress.energy, 10);
    const moved = { ...turned.state, allocation: allIn("weapons") };
    const next = applyResearchTurn(turn(moved, 50));
    assert.equal(next.state.progress.energy, 10);
    assert.equal(next.state.level.energy, 3);
    assert.equal(next.state.progress.weapons, 50);
  });

  it("redistributes or refunds a maxed field and refunds a finished empire", () => {
    const levels = emptyLevels();
    levels.energy = 42;
    const redistributed = planResearchSpend({
      resources: 700,
      budgetPct: 100,
      allocation: allIn("energy"),
      levels,
      config,
      generalized: false,
      grPrimary: "energy",
    });
    assert.equal(redistributed.refunded, 0);
    assert.equal(sumShares(redistributed.shares), 700);
    assert.equal(redistributed.shares.energy, 0);
    assert.equal(redistributed.shares.weapons, 100);

    const refunded = planResearchSpend({
      resources: 700,
      budgetPct: 100,
      allocation: allIn("energy"),
      levels,
      config: { ...config, maxedFieldPolicy: "refund" },
      generalized: false,
      grPrimary: "energy",
    });
    assert.equal(refunded.refunded, 700);
    assert.equal(sumShares(refunded.shares), 0);

    const finished = emptyLevels(42);
    const state = initialResearchState({ config, startingTech: finished, budgetPct: 100 });
    const turned = applyResearchTurn(turn(state, 500));
    assert.equal(turned.refunded, 500);
    assert.equal(turned.spent, 0);
    assert.equal(turned.state.treasury, 500);
    assert.equal(turned.state.level.planetary, 42);
  });

  it("splits generalized research from the raw weights", () => {
    const weights = normalizedGrWeights(config, "energy");
    assert.ok(Math.abs(weights.energy - (50 * 100) / 120) < 1e-9);
    assert.ok(Math.abs(weights.weapons - (10 * 100) / 120) < 1e-9);
    const total = FIELDS.reduce((sum, field) => sum + weights[field], 0);
    assert.ok(Math.abs(total - 100) < 0.001);
    const plan = planResearchSpend({
      resources: 1000,
      budgetPct: 100,
      allocation: evenAllocation(),
      levels: emptyLevels(),
      config,
      generalized: true,
      grPrimary: "energy",
    });
    assert.deepEqual(plan.shares, {
      energy: 500,
      weapons: 100,
      propulsion: 100,
      construction: 100,
      electronics: 100,
      biotechnology: 100,
      miniaturization: 100,
      planetary: 100,
    });
    assert.equal(sumShares(plan.shares), 1200);

    const flat = parseResearchConfig({
      ...config,
      generalizedResearch: { grPrimaryPct: 30, grOtherPct: 10, grNormalizeTo100: false, lockedFieldEfficiency: 1 },
    });
    assert.equal(flat.ok, true);
    if (!flat.ok) return;
    const exact = normalizedGrWeights(flat.config, "weapons");
    assert.equal(exact.weapons, 30);
    assert.equal(exact.energy, 10);
    const rejected = parseResearchConfig({
      ...config,
      generalizedResearch: { grPrimaryPct: 40, grOtherPct: 10, grNormalizeTo100: false, lockedFieldEfficiency: 1 },
    });
    assert.equal(rejected.ok, false);
    if (!rejected.ok) assert.match(rejected.problems.join("\n"), /grNormalizeTo100 is false/);
  });

  it("sends a maxed locked field to the primary and a maxed primary out evenly", () => {
    const levels = emptyLevels();
    levels.weapons = 42;
    const toPrimary = planResearchSpend({
      resources: 120,
      budgetPct: 100,
      allocation: evenAllocation(),
      levels,
      config,
      generalized: true,
      grPrimary: "energy",
    });
    assert.equal(toPrimary.shares.weapons, 0);
    assert.equal(toPrimary.shares.energy, 72);
    assert.equal(toPrimary.shares.propulsion, 12);
    assert.equal(sumShares(toPrimary.shares), 144);
    assert.ok(toPrimary.shares.energy > toPrimary.shares.propulsion);

    const primaryMaxed = emptyLevels();
    primaryMaxed.energy = 42;
    const onward = planResearchSpend({
      resources: 700,
      budgetPct: 100,
      allocation: evenAllocation(),
      levels: primaryMaxed,
      config,
      generalized: true,
      grPrimary: "energy",
    });
    assert.equal(onward.shares.energy, 0);
    assert.equal(sumShares(onward.shares), 840);
    const values = FIELDS.filter((field) => field !== "energy").map((field) => onward.shares[field]);
    assert.ok(Math.max(...values) - Math.min(...values) <= 1);
  });
});

function parsedCosts() {
  const parsed = parseCostTable(JSON.parse(readFileSync(join(root, "research-costs.json"), "utf8")) as unknown);
  if (!parsed.ok) throw new Error(parsed.problems.join("\n"));
  return parsed.costs;
}

function parsedConfig() {
  const parsed = parseResearchConfig(JSON.parse(readFileSync(join(root, "research.config.json"), "utf8")) as unknown);
  if (!parsed.ok) throw new Error(parsed.problems.join("\n"));
  return parsed.config;
}

function factorMap(factor: number): Record<Field, number> {
  return {
    energy: factor,
    weapons: factor,
    propulsion: factor,
    construction: factor,
    electronics: factor,
    biotechnology: factor,
    miniaturization: factor,
    planetary: factor,
  };
}

function allIn(field: Field): Record<Field, number> {
  const allocation = emptyLevels(0);
  allocation[field] = 100;
  return allocation;
}

function sumShares(shares: Record<Field, number>): number {
  return FIELDS.reduce((sum, field) => sum + shares[field], 0);
}

function turn(state: ResearchState, resources: number) {
  return {
    state,
    resources,
    config,
    costs,
    factors: normal,
    slowTech: false,
    generalized: false,
    prt: "JoAT",
  };
}
