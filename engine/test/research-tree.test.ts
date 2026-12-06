import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  buildCatalog,
  filterCatalog,
  initialResearchState,
  partDetail,
  researchProfileFromRace,
  buildLibrary,
  type LibraryFile,
} from "../src/research/index.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../tech-tree/scale42");
const built = buildLibrary(readSeed());

describe("tech tree", () => {
  it("hides parts a race cannot use and marks research states", () => {
    const registry = ready();
    const joat = catalogFor("JoAT", []);
    const delight = joat.find((part) => part.id === "settlers-delight");
    assert.equal(delight?.available, false);
    assert.match(delight?.reason ?? "", /Requires PRT: HE/);
    assert.equal(filterCatalog(joat, query()).some((part) => part.id === "settlers-delight"), false);
    assert.equal(filterCatalog(joat, query({ showUnusable: true })).some((part) => part.id === "settlers-delight"), true);
    const he = catalogFor("HE", []);
    assert.equal(he.find((part) => part.id === "settlers-delight")?.available, true);
    assert.equal(he.find((part) => part.id === "settlers-delight")?.state, "researched");
    const mizer = joat.find((part) => part.id === "fuel-mizer");
    assert.equal(mizer?.available, false);
    assert.match(mizer?.reason ?? "", /Requires trait: IFE/);
    const efficient = catalogFor("JoAT", ["ImprovedFuelEfficiency"]);
    assert.equal(efficient.find((part) => part.id === "fuel-mizer")?.available, true);
    const banned = catalogFor("JoAT", ["NoRamScoopEngines"]);
    assert.match(banned.find((part) => part.id === "void-scoop")?.reason ?? "", /Banned for your race: NRSE/);
    assert.equal(joat.find((part) => part.id === "cinder-drive")?.state, "researched");
    assert.equal(joat.find((part) => part.id === "cinder-drive")?.image, "images/components/cinder-drive.png");
    assert.equal(joat.find((part) => part.id === "quick-jump-5")?.state, "soon");
    assert.equal(joat.find((part) => part.id === "langston-shell")?.researchable, true);
    assert.equal(joat.find((part) => part.id === "langston-shell")?.mt, true);
    const found = filterCatalog(joat, query({ text: "quick jump", field: "propulsion", state: "soon" }));
    assert.ok(found.some((part) => part.id === "quick-jump-5"));
    assert.ok(found.every((part) => part.state === "soon" && part.required.propulsion > 0 && part.name.toLowerCase().includes("quick jump")));
  });

  it("prices the path without subtracting banked progress", () => {
    const registry = ready();
    const profile = researchProfileFromRace(
      { prt: "JoAT", lrts: [], rates: [1, 1, 1, 1, 1, 1], tech: [0, 0, 0, 0, 0, 0] },
      registry.config,
    );
    assert.equal(profile.ok, true);
    if (!profile.ok) return;
    const state = initialResearchState({ config: registry.config, startingTech: profile.profile.startingTech });
    const first = partDetail({ registry, profile: profile.profile, state, partId: "quick-jump-5" });
    assert.ok(first);
    if (!first) return;
    assert.equal(first.missing.propulsion, 2);
    assert.ok(first.path.resources >= 50);
    state.progress.propulsion = 40;
    const banked = partDetail({ registry, profile: profile.profile, state, partId: "quick-jump-5" });
    assert.equal(banked?.path.resources, first.path.resources);
    assert.equal(banked?.path.turns, null);
    state.lastPool = 100;
    state.lastShares.propulsion = 100;
    const paced = partDetail({ registry, profile: profile.profile, state, partId: "quick-jump-5" });
    assert.equal(typeof paced?.path.turns, "number");
  });
});

function catalogFor(prt: string, lrts: string[]) {
  const registry = ready();
  const profile = researchProfileFromRace({ prt, lrts, rates: [1, 1, 1, 1, 1, 1], tech: [0, 0, 0, 0, 0, 0] }, registry.config);
  assert.equal(profile.ok, true);
  if (!profile.ok) throw new Error("race profile failed");
  const state = initialResearchState({ config: registry.config, startingTech: profile.profile.startingTech });
  return buildCatalog({ registry, profile: profile.profile, state });
}

function query(extra: Partial<{ text: string; field: "propulsion"; state: "soon"; showUnusable: boolean }> = {}) {
  return {
    showUnusable: extra.showUnusable ?? false,
    combinedOnly: false,
    planetaryOnly: false,
    ...(extra.text ? { text: extra.text } : {}),
    ...(extra.field ? { field: extra.field } : {}),
    ...(extra.state ? { state: extra.state } : {}),
  };
}

function ready() {
  assert.equal(built.ok, true, built.ok ? "" : built.problems.slice(0, 8).join("\n"));
  if (!built.ok) throw new Error("library failed");
  return built.registry;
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
