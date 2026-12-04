import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  allInAllocation,
  emptyLevels,
  evenAllocation,
  evenSplitAllocation,
  FIELDS,
  focusAllocation,
  parseResearchConfig,
  redistributeAllocation,
  validateAllocation,
  type Field,
} from "../src/research/index.js";

const config = parsedConfig();
const unlocked = emptyLocks(false);

describe("allocation editing", () => {
  it("keeps the total at 100 and never goes negative", () => {
    const current = evenAllocation();
    const moved = redistributeAllocation(current, "energy", 40, unlocked);
    assert.equal(sum(moved), 100);
    assert.equal(moved.energy, 40);
    for (const field of FIELDS) assert.ok(moved[field] >= 0);
    const locked = { ...unlocked, weapons: true };
    const held = redistributeAllocation(moved, "energy", 10, locked);
    assert.equal(held.weapons, moved.weapons);
    assert.equal(sum(held), 100);
    const stuck = redistributeAllocation(allInAllocation("energy", unlocked, current), "weapons", 25, { ...unlocked, energy: true, weapons: false, propulsion: true, construction: true, electronics: true, biotechnology: true, miniaturization: true, planetary: true });
    assert.equal(stuck.weapons, 0);
    assert.equal(sum(stuck), 100);
  });

  it("rejects budgets and splits the server would refuse", () => {
    const current = evenAllocation();
    const badBudget = validateAllocation({
      allocation: current,
      budgetPct: 101,
      config,
      generalized: false,
      locks: unlocked,
      previous: current,
      previousLocks: unlocked,
    });
    assert.equal(badBudget.ok, false);
    const badTotal = { ...current, energy: current.energy + 1 };
    const badSplit = validateAllocation({
      allocation: badTotal,
      budgetPct: 15,
      config,
      generalized: false,
      locks: unlocked,
      previous: current,
      previousLocks: unlocked,
    });
    assert.equal(badSplit.ok, false);
    if (!badSplit.ok) assert.match(badSplit.message, /total 100/);
    const locked = validateAllocation({
      allocation: { ...current, energy: 20 },
      budgetPct: 15,
      config,
      generalized: false,
      locks: { ...unlocked, energy: true },
      previous: current,
      previousLocks: { ...unlocked, energy: true },
    });
    assert.equal(locked.ok, false);
    if (!locked.ok) assert.match(locked.message, /Energy is locked/);
    const gr = validateAllocation({
      allocation: current,
      budgetPct: 15,
      config,
      generalized: true,
      locks: unlocked,
      previous: current,
      previousLocks: unlocked,
    });
    assert.equal(gr.ok, false);
    if (!gr.ok) assert.match(gr.message, /Generalized Research/);
  });

  it("focuses unlocked fields on the remaining cost", () => {
    const missing = emptyLevels(0);
    missing.weapons = 3;
    missing.propulsion = 1;
    const next = focusAllocation(missing, unlocked, evenAllocation());
    assert.equal(sum(next), 100);
    assert.equal(next.weapons, 75);
    assert.equal(next.propulsion, 25);
    assert.equal(evenSplitAllocation(unlocked, next).planetary, 9);
  });
});

function parsedConfig() {
  const root = join(dirname(fileURLToPath(import.meta.url)), "../../tech-tree/scale42");
  const parsed = parseResearchConfig(JSON.parse(readFileSync(join(root, "research.config.json"), "utf8")) as unknown);
  if (!parsed.ok) throw new Error(parsed.problems.join("\n"));
  return parsed.config;
}

function emptyLocks(value: boolean): Record<Field, boolean> {
  return {
    energy: value,
    weapons: value,
    propulsion: value,
    construction: value,
    electronics: value,
    biotechnology: value,
    miniaturization: value,
    planetary: value,
  };
}

function sum(values: Record<Field, number>): number {
  return FIELDS.reduce((total, field) => total + values[field], 0);
}
