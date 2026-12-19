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
    part({ id: "laser", name: "Laser", category: "BeamWeapon", slotType: "Beam", mass: 1, sortNumber: 2, keyStat: 10, discounted: { resources: 8, ironium: 0, boranium: 0, germanium: 4 }, techLevel: { energy: 0, weapons: 1, propulsion: 0, construction: 0, electronics: 0, biotechnology: 0, miniaturization: 0, planetary: 0 } }),
    part({ id: "x-ray", name: "X-Ray Laser", category: "BeamWeapon", slotType: "Beam", mass: 3, sortNumber: 4, keyStat: 22, techLevel: { energy: 0, weapons: 6, propulsion: 0, construction: 0, electronics: 0, biotechnology: 0, miniaturization: 0, planetary: 0 } }),
    part({ id: "cinder", name: "Cinder Drive", category: "Engine", slotType: "Engine", mass: 8, sortNumber: 1, keyStat: 4, statRows: [{ label: "Ideal warp", value: "4" }] }),
    part({ id: "alpha", name: "Alpha Drive", category: "Engine", slotType: "Engine", mass: 17, sortNumber: 14, keyStat: 8 }),
    part({ id: "scanner", name: "Bat Scanner", category: "Scanner", slotType: "Scanner", mass: 2, sortNumber: 1, keyStat: null }),
  ];

  it("filters by category and query, then sorts", () => {
    assert.deepEqual(partCategories(parts), ["BeamWeapon", "Engine", "Scanner"]);
    assert.deepEqual(filterParts(parts, { query: "laser", category: "BeamWeapon", sort: "mass" }).map((item) => item.id), ["laser", "x-ray"]);
    assert.deepEqual(filterParts(parts, { query: "", category: null, sort: "tech" }).map((item) => item.id), ["scanner", "cinder", "alpha", "laser", "x-ray"]);
    assert.equal(filterParts(parts, { query: "", category: null, sort: "cost" })[0]?.id, "laser");
  });

  it("sorts each column in both directions", () => {
    assert.deepEqual(filterParts(parts, { query: "", category: "Engine", sort: "name", direction: "desc" }).map((item) => item.id), ["cinder", "alpha"]);
    assert.deepEqual(filterParts(parts, { query: "", category: "Engine", sort: "mass", direction: "desc" }).map((item) => item.id), ["alpha", "cinder"]);
    assert.deepEqual(filterParts(parts, { query: "", category: "BeamWeapon", sort: "cost", direction: "desc" }).map((item) => item.id), ["x-ray", "laser"]);
    assert.deepEqual(filterParts(parts, { query: "", category: "BeamWeapon", sort: "tech", direction: "asc" }).map((item) => item.id), ["laser", "x-ray"]);
    assert.deepEqual(filterParts(parts, { query: "", category: "BeamWeapon", sort: "tech", direction: "desc" }).map((item) => item.id), ["x-ray", "laser"]);
  });

  it("sorts key stats by category and falls back to sort number", () => {
    assert.deepEqual(filterParts(parts, { query: "", category: "Engine", sort: "keyStat" }).map((item) => item.id), ["cinder", "alpha"]);
    assert.deepEqual(filterParts(parts, { query: "", category: "BeamWeapon", sort: "keyStat", direction: "desc" }).map((item) => item.id), ["x-ray", "laser"]);
    assert.deepEqual(filterParts(parts, { query: "", category: "Scanner", sort: "keyStat" }).map((item) => item.id), ["scanner"]);
  });

  it("matches category and marker text", () => {
    assert.deepEqual(filterParts(parts, { query: "engine", category: null, sort: "name" }).map((item) => item.id), ["alpha", "cinder"]);
    assert.deepEqual(filterParts(parts, { query: "scn", category: null, sort: "name" }).map((item) => item.id), ["scanner"]);
  });
});
