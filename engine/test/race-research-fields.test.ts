import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { parseResearchConfig, researchProfileFromRace } from "../src/research/index.js";
import {
  PRTS,
  RESEARCH_FIELDS,
  balance,
  defaultRace,
  expensiveBaselineRaise,
  raceFromJson,
  raceToJson,
  researchFieldLevel,
  researchFieldRate,
  startLevelRange,
  techCurve,
  terms,
  validate,
  withResearchLevel,
  withResearchRate,
} from "../src/race/index.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../tech-tree/scale42/research.config.json");

describe("research fields", () => {
  it("prices steps of 1 through 6 on the existing curve", () => {
    assert.deepEqual(
      [1, 2, 3, 4, 5, 6].map((step) => techCurve(step)),
      [50, 150, 350, 750, 1550, 3150],
    );
    assert.deepEqual(
      [-4, -5, -6].map((step) => techCurve(step)),
      [-750, -1550, -3150],
    );
  });

  it("keeps today's price inside the old window and prices the new steps", () => {
    const baselines = [0, 1, 3, 6];
    const table = baselines.map((base) =>
      [0, 1, 2, 3, 4, 5, 6].map((level) => {
        const points = -techCurve(level - base);
        return points === 0 ? 0 : points;
      }),
    );
    assert.deepEqual(table, [
      [0, -50, -150, -350, -750, -1550, -3150],
      [50, 0, -50, -150, -350, -750, -1550],
      [350, 150, 50, 0, -50, -150, -350],
      [3150, 1550, 750, 350, 150, 50, 0],
    ]);
  });

  it("opens every PRT with the new fields at Normal and level 0", () => {
    for (const prt of PRTS) {
      const race = defaultRace(prt);
      assert.equal(balance(race), balance(raceFromJson(withoutMaps(raceToJson(race)))));
      assert.equal(researchFieldLevel(race, 6), 0);
      assert.equal(researchFieldLevel(race, 7), 0);
      assert.equal(researchFieldRate(race, 6), 1);
      assert.equal(researchFieldRate(race, 7), 1);
      assert.equal(race.tech8?.Miniaturization, 0);
      assert.equal(race.tech8?.["Planetary/Orbital"], 0);
      assert.equal(race.rates8?.Miniaturization, 1);
      assert.equal(race.rates8?.["Planetary/Orbital"], 1);
    }
  });

  it("loads an old file without the maps and keeps its points", () => {
    const fresh = defaultRace("JoAT");
    const old = withoutMaps(raceToJson(fresh));
    const loaded = raceFromJson(old);
    assert.equal(balance(loaded), 300);
    assert.deepEqual(validate(loaded), []);
    assert.deepEqual(loaded.rates, [1, 1, 1, 1, 1, 1]);
    assert.deepEqual(loaded.tech, [3, 3, 5, 5, 3, 3]);
    assert.equal(loaded.tech8?.Miniaturization, 0);
    assert.equal(loaded.rates8?.["Planetary/Orbital"], 1);
    const saved = raceToJson(loaded);
    assert.equal(saved.rates8.Miniaturization, 1);
    assert.equal(saved.tech8["Planetary/Orbital"], 0);
    assert.equal(balance(raceFromJson(saved)), 300);
    assert.deepEqual(raceToJson(raceFromJson(saved)), saved);
  });

  it("lets rates8 and tech8 replace the six arrays when both are stored", () => {
    const loaded = raceFromJson({
      ...withoutMaps(raceToJson(defaultRace("HE"))),
      tech: [1, 1, 1, 1, 1, 1],
      tech8: {
        Energy: 6,
        Weapons: 1,
        Propulsion: 1,
        Construction: 1,
        Electronics: 1,
        Biotechnology: 1,
        Miniaturization: 0,
        "Planetary/Orbital": 2,
        leftover: 9,
      },
      rates8: {
        Miniaturization: 0,
        ignored: 4,
      },
    });
    assert.equal(loaded.tech[0], 6);
    assert.equal(loaded.tech8?.["Planetary/Orbital"], 2);
    assert.equal(loaded.rates8?.Miniaturization, 0);
    assert.equal(loaded.rates[0], 1);
    assert.equal("leftover" in (loaded.tech8 ?? {}), false);
    assert.equal(balance(loaded) - 1200, -techCurve(5) - techCurve(2) - 150);
  });

  it("accepts 0 and 6 for every field and rejects -1 and 7", () => {
    for (const prt of PRTS) {
      const race = defaultRace(prt);
      for (let index = 0; index < RESEARCH_FIELDS.length; index += 1) {
        assert.deepEqual(startLevelRange(race, index), { min: 0, max: 6 });
        const low = withResearchLevel(race, index, 0);
        const high = withResearchLevel(race, index, 6);
        assert.equal(validate(low).some((error) => error.includes("tech must")), false);
        assert.equal(validate(high).some((error) => error.includes("tech must")), false);
        const under = withResearchLevel(race, index, -1);
        const over = withResearchLevel(race, index, 7);
        const name = RESEARCH_FIELDS[index];
        assert.equal(validate(under).includes(`${name} tech must be 0-6`), true);
        assert.equal(validate(over).includes(`${name} tech must be 0-6`), true);
      }
    }
  });

  it("prices HE Energy 6 and WM Weapons 0 on the same curve", () => {
    const he = defaultRace("HE");
    he.tech[0] = 6;
    assert.equal(balance(he) - 1200, -1550);
    assert.deepEqual(validate(he), ["balance below 0"]);
    const wm = defaultRace("WM");
    wm.tech[1] = 0;
    assert.equal(balance(wm) - 300, 3150);
    assert.deepEqual(validate(wm), []);
  });

  it("counts eight cheap and expensive fields and leaves the new baseline at 0", () => {
    const cheap = withResearchRate(defaultRace("JoAT"), 6, 0);
    assert.equal(balance(cheap) - 300, -150);
    const planetary = withResearchLevel(defaultRace("JoAT"), 7, 6);
    assert.equal(balance(planetary) - 300, -3150);
    const both = withResearchLevel(withResearchRate(defaultRace("WM"), 6, 0), 7, 6);
    both.tech[1] = 0;
    assert.equal(balance(both) - 300, 3150 - 150 - 3150);

    const he = defaultRace("HE");
    he.exp_tech3 = true;
    const raised = withResearchLevel(withResearchRate(he, 6, 2), 6, 3);
    assert.equal(expensiveBaselineRaise(raised), 0);
    const tech = terms(raised).find((row) => row.label === "Starting tech vs PRT baseline");
    const rates = terms(raised).find((row) => row.label === "Research rates");
    assert.equal(tech?.points, -350);
    assert.equal(rates?.points, 150);
  });
});

describe("research profile eight fields", () => {
  const parsed = parseResearchConfig(JSON.parse(readFileSync(root, "utf8")));
  if (!parsed.ok) throw new Error(parsed.problems.join("\n"));
  const config = parsed.config;

  it("keeps Miniaturization and Planetary at Normal and 0 without the maps", () => {
    const profile = researchProfileFromRace(
      { prt: "JoAT", lrts: [], rates: [0, 2, 1, 1, 1, 1], tech: [3, 3, 5, 5, 3, 3] },
      config,
    );
    assert.equal(profile.ok, true);
    if (!profile.ok) return;
    assert.equal(profile.profile.factorNames.energy, "cheap");
    assert.equal(profile.profile.factorNames.weapons, "expensive");
    assert.equal(profile.profile.factorNames.miniaturization, "normal");
    assert.equal(profile.profile.factorNames.planetary, "normal");
    assert.equal(profile.profile.startingTech.miniaturization, 0);
    assert.equal(profile.profile.startingTech.planetary, 0);
    assert.equal(profile.profile.factors.miniaturization, 1);
  });

  it("reads rates8 and tech8 when they are present", () => {
    const profile = researchProfileFromRace(
      {
        prt: "WM",
        lrts: [],
        rates: [1, 1, 1, 1, 1, 1],
        tech: [4, 6, 1, 1, 1, 1],
        rates8: { Miniaturization: 0, "Planetary/Orbital": 2 },
        tech8: { Miniaturization: 4, "Planetary/Orbital": 6, Energy: 0 },
      },
      config,
    );
    assert.equal(profile.ok, true);
    if (!profile.ok) return;
    assert.equal(profile.profile.factorNames.miniaturization, "cheap");
    assert.equal(profile.profile.factors.miniaturization, 0.5);
    assert.equal(profile.profile.factorNames.planetary, "expensive");
    assert.equal(profile.profile.factors.planetary, 1.75);
    assert.equal(profile.profile.startingTech.miniaturization, 4);
    assert.equal(profile.profile.startingTech.planetary, 6);
    assert.equal(profile.profile.startingTech.energy, 0);
    assert.equal(profile.profile.startingTech.weapons, 6);
  });
});

function withoutMaps(value: { rates8?: unknown; tech8?: unknown }): Record<string, unknown> {
  const copy = { ...value } as Record<string, unknown>;
  delete copy.rates8;
  delete copy.tech8;
  return copy;
}
