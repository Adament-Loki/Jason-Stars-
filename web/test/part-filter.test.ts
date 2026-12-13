import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PartCard } from "../src/designer/api.ts";
import { filterParts, partCategories } from "../src/designer/partFilter.ts";

function part(overrides: Partial<PartCard> & Pick<PartCard, "id" | "name" | "category">): PartCard {
  return {
    slotType: "General",
    cost: { resources: 10, ironium: 1, boranium: 1, germanium: 1 },
    discounted: { resources: 10, ironium: 1, boranium: 1, germanium: 1 },
    mass: 5,
    image: null,
    description: overrides.name,
    sortNumber: 1,
    headline: overrides.name,
    statRows: [],
    techLevel: { energy: 0, weapons: 0, propulsion: 0, construction: 0, electronics: 0, biotechnology: 0, miniaturization: 0, planetary: 0 },
    missing: {},
    requires: { techLevel: { energy: 0, weapons: 0, propulsion: 0, construction: 0, electronics: 0, biotechnology: 0, miniaturization: 0, planetary: 0 }, requiresPRT: [], bannedPRT: [], requiresLRT: [], bannedLRT: [] },
    tags: [],
    available: true,
    reason: null,
    ...overrides,
  };
}

describe("part filter", () => {
  const parts = [
    part({ id: "laser", name: "Laser", category: "BeamWeapon", mass: 1, sortNumber: 2, discounted: { resources: 8, ironium: 0, boranium: 0, germanium: 4 } }),
    part({ id: "x-ray", name: "X-Ray Laser", category: "BeamWeapon", mass: 3, sortNumber: 4 }),
    part({ id: "cinder", name: "Cinder Drive", category: "Engine", mass: 8, sortNumber: 1 }),
  ];

  it("filters by category and query, then sorts", () => {
    assert.deepEqual(partCategories(parts), ["BeamWeapon", "Engine"]);
    assert.deepEqual(filterParts(parts, { query: "laser", category: "BeamWeapon", sort: "mass" }).map((item) => item.id), ["laser", "x-ray"]);
    assert.deepEqual(filterParts(parts, { query: "", category: null, sort: "tech" }).map((item) => item.id), ["cinder", "laser", "x-ray"]);
    assert.equal(filterParts(parts, { query: "", category: null, sort: "cost" })[0]?.id, "laser");
  });
});
