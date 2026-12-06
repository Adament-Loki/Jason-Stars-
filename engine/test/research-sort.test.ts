import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applySortNumbers, assignSortNumbers, categoriesTouched, withSortNumber, type SortableComponent } from "../src/research/sort.js";

function shield(path: string, id: string, name: string, shield: number): SortableComponent {
  return { path, id, name, category: "Shield", stats: { shield } };
}

describe("component sort numbers", () => {
  it("orders a type by relative value and numbers the slots from 1", () => {
    const numbers = assignSortNumbers([
      shield("components/shield/cow.json", "cow", "Cow-hide Shield", 40),
      shield("components/shield/mole.json", "mole", "Mole-skin Shield", 25),
      shield("components/shield/wolf.json", "wolf", "Wolverine", 60),
    ]);
    assert.equal(numbers.get("components/shield/mole.json"), 1);
    assert.equal(numbers.get("components/shield/cow.json"), 2);
    assert.equal(numbers.get("components/shield/wolf.json"), 3);
  });

  it("shifts every later slot when a component is upgraded past its neighbor", () => {
    const before = assignSortNumbers([
      shield("components/shield/mole.json", "mole", "Mole-skin Shield", 25),
      shield("components/shield/cow.json", "cow", "Cow-hide Shield", 40),
      shield("components/shield/wolf.json", "wolf", "Wolverine", 60),
    ]);
    const after = assignSortNumbers([
      shield("components/shield/mole.json", "mole", "Mole-skin Shield", 50),
      shield("components/shield/cow.json", "cow", "Cow-hide Shield", 40),
      shield("components/shield/wolf.json", "wolf", "Wolverine", 60),
    ]);
    assert.equal(before.get("components/shield/mole.json"), 1);
    assert.equal(after.get("components/shield/cow.json"), 1);
    assert.equal(after.get("components/shield/mole.json"), 2);
    assert.equal(after.get("components/shield/wolf.json"), 3);
  });

  it("renumbers the type when a component is added and leaves a description edit alone", () => {
    const mole = `${JSON.stringify({ id: "mole", name: "Mole", category: "Shield", stats: { shield: 25 }, sortNumber: 1 }, null, 2)}\n`;
    const cow = `${JSON.stringify({ id: "cow", name: "Cow", category: "Shield", stats: { shield: 40 }, sortNumber: 2 }, null, 2)}\n`;
    const before = new Map([
      ["components/shield/mole.json", mole],
      ["components/shield/cow.json", cow],
    ]);
    const described = mole.replace("Mole", "Mole-skin");
    assert.equal(categoriesTouched(before, new Map([...before, ["components/shield/mole.json", described]])).size, 0);

    const added = `${JSON.stringify({ id: "hide", name: "Hide", category: "Shield", stats: { shield: 30 } }, null, 2)}\n`;
    const after = new Map([...before, ["components/shield/hide.json", added]]);
    const dirty = categoriesTouched(before, after);
    assert.deepEqual([...dirty], ["Shield"]);
    const patched = applySortNumbers(after, dirty);
    assert.equal(JSON.parse(patched.get("components/shield/hide.json") ?? "").sortNumber, 2);
    assert.equal(JSON.parse(patched.get("components/shield/cow.json") ?? "").sortNumber, 3);
    assert.equal(patched.has("components/shield/mole.json"), false);
  });

  it("inserts the sort number after the category", () => {
    const text = '{\n  "id": "mole",\n  "category": "Shield",\n  "stats": { "shield": 25 }\n}\n';
    const written = withSortNumber(text, 4);
    assert.match(written, /"category": "Shield",\n {2}"sortNumber": 4,/);
    assert.equal(withSortNumber(written, 5).includes('"sortNumber": 5'), true);
  });
});
