import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  buildLibrary,
  derivedCombination,
  discountedCost,
  requirementLevels,
  shipCloakPercent,
  shipJammer,
  type Field,
  type LibraryFile,
  type TechPart,
} from "../src/research/index.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../tech-tree/scale42");
const built = buildLibrary(readSeed());

describe("combined parts", () => {
  it("derives cost and mass and caps cloak and jamming", () => {
    const registry = ready();
    const suite = part(registry, "scout-suite");
    const constituents = suite.constituents.map((id) => part(registry, id));
    const derived = derivedCombination(suite, constituents);
    const resources = constituents.reduce((sum, item) => sum + item.cost.resources, 0);
    assert.equal(derived.cost.resources, Math.ceil(1.25 * resources));
    assert.equal(derived.mass, constituents.reduce((sum, item) => sum + item.mass, 0));
    assert.equal(derived.cost.resources, suite.cost.resources);
    const cloak = part(registry, "ultra-stealth-cloak");
    const jammer = part(registry, "jammer-50");
    assert.equal(shipCloakPercent([cloak, cloak]), 90);
    assert.equal(shipJammer([jammer, jammer, jammer]), 0.95);
    assert.equal(discountedCost(100, 0, registry.config), 100);
    assert.equal(discountedCost(100, 1, registry.config), 96);
    assert.equal(discountedCost(100, 20, registry.config), 25);
    assert.equal(discountedCost(7, 1, registry.config), 7);
  });

  it("uses the higher of the combined part and each constituent", () => {
    const zeros = empty();
    const parent = {
      techLevel: { ...zeros, propulsion: 1, miniaturization: 4 },
      techByPRT: {},
      constituents: ["child"],
    };
    const child = {
      techLevel: { ...zeros, propulsion: 7 },
      techByPRT: { HE: { propulsion: 5 } },
    };
    const lookup = () => child;
    assert.equal(requirementLevels(parent, lookup, "HE").propulsion, 5);
    assert.equal(requirementLevels(parent, lookup, "AR").propulsion, 7);
    assert.equal(requirementLevels(parent, lookup, "HE").miniaturization, 4);
    const registry = ready();
    const suite = part(registry, "scout-suite");
    const required = requirementLevels(suite, (id) => registry.parts.get(id), "JoAT");
    assert.ok(required.electronics >= 12);
    assert.ok(required.energy >= 34);
  });
});

function ready() {
  assert.equal(built.ok, true, built.ok ? "" : built.problems.slice(0, 8).join("\n"));
  if (!built.ok) throw new Error("library failed");
  return built.registry;
}

function part(registry: ReturnType<typeof ready>, id: string): TechPart {
  const found = registry.parts.get(id);
  if (!found) throw new Error(`missing ${id}`);
  return found;
}

function empty(): Record<Field, number> {
  return {
    energy: 0,
    weapons: 0,
    propulsion: 0,
    construction: 0,
    electronics: 0,
    biotechnology: 0,
    miniaturization: 0,
    planetary: 0,
  };
}

function readSeed(): LibraryFile[] {
  const paths = [
    ...walk(join(root, "components")),
    ...walk(join(root, "hulls")),
    join(root, "slot-types.json"),
    join(root, "research-costs.json"),
    join(root, "research.config.json"),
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
