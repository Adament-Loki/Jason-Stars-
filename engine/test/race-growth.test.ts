import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  AR_SURFACE_NOTE,
  HOMEWORLD_START_POP,
  HOMEWORLD_YEARS,
  LRTS,
  POPULATION_MODIFIERS,
  PRTS,
  balance,
  defaultRace,
  maxPopulation,
  ninetyPercentYear,
  planetHabitability,
  populationModifiers,
  projectHomeworld,
  type Race,
} from "../src/race/index.js";

function plain(prt: Race["prt"] = "WM", growth = 15): Race {
  const race = defaultRace(prt);
  race.lrts = [];
  race.growth = growth;
  return race;
}

describe("population modifiers", () => {
  it("lists every PRT and every LRT", () => {
    const keys = Object.keys(POPULATION_MODIFIERS).sort();
    const expected = [...PRTS, ...LRTS.map((row) => row.id)].sort();
    assert.deepEqual(keys, expected);
  });

  it("applies HE growth × 2 and max pop × 3/5", () => {
    const factors = populationModifiers(plain("HE"));
    assert.equal(factors.maxPopNum, 3);
    assert.equal(factors.maxPopDen, 5);
    assert.equal(factors.growthNum, 2);
    assert.equal(factors.growthDen, 1);
    assert.deepEqual(factors.applied.map((row) => row.id), ["HE"]);
  });

  it("applies JoAT max pop × 6/5 and not HE growth", () => {
    const factors = populationModifiers(plain("JoAT"));
    assert.equal(factors.maxPopNum, 6);
    assert.equal(factors.maxPopDen, 5);
    assert.equal(factors.growthNum, 1);
    assert.deepEqual(factors.applied.map((row) => row.id), ["JoAT"]);
  });

  it("applies only Basic Remote Mining as × 11/10", () => {
    const race = plain("WM");
    race.lrts = ["OnlyBasicRemoteMining"];
    const factors = populationModifiers(race);
    assert.equal(factors.maxPopNum, 11);
    assert.equal(factors.maxPopDen, 10);
    assert.equal(factors.growthNum, 1);
    assert.deepEqual(factors.applied.map((row) => row.id), ["OnlyBasicRemoteMining"]);
  });

  it("multiplies JoAT and Only Basic Remote Mining to 1.32", () => {
    const race = plain("JoAT");
    race.lrts = ["OnlyBasicRemoteMining"];
    const factors = populationModifiers(race);
    assert.equal(factors.maxPopNum * 100, factors.maxPopDen * 132);
    assert.equal(maxPopulation(100, factors.maxPopNum, factors.maxPopDen), 1_320_000);
  });

  it("multiplies HE and Only Basic Remote Mining to 0.66", () => {
    const race = plain("HE");
    race.lrts = ["OnlyBasicRemoteMining"];
    const factors = populationModifiers(race);
    assert.equal(factors.maxPopNum * 100, factors.maxPopDen * 66);
    assert.equal(factors.growthNum, 2);
    assert.equal(maxPopulation(100, factors.maxPopNum, factors.maxPopDen), 660_000);
  });

  it("gives Alternate Reality no population factor and the starbase note", () => {
    const factors = populationModifiers(plain("AR"));
    assert.equal(factors.maxPopNum, 1);
    assert.equal(factors.maxPopDen, 1);
    assert.equal(factors.growthNum, 1);
    assert.equal(factors.applied[0]?.note, AR_SURFACE_NOTE);
    const withMining = plain("AR");
    withMining.lrts = ["OnlyBasicRemoteMining"];
    const both = populationModifiers(withMining);
    assert.equal(both.maxPopNum, 11);
    assert.equal(both.maxPopDen, 10);
    assert.equal(both.applied.some((row) => row.note === AR_SURFACE_NOTE), true);
  });

  it("gives Inner Love no population factor", () => {
    const factors = populationModifiers(plain("IL"));
    assert.equal(factors.maxPopNum, 1);
    assert.equal(factors.maxPopDen, 1);
    assert.equal(factors.growthNum, 1);
    assert.deepEqual(factors.applied, []);
  });

  it("leaves every other trait at factor 1", () => {
    for (const prt of PRTS) {
      if (prt === "HE" || prt === "JoAT") continue;
      const factors = populationModifiers(plain(prt));
      assert.equal(factors.maxPopNum, 1, prt);
      assert.equal(factors.growthNum, 1, prt);
    }
    for (const lrt of LRTS) {
      if (lrt.id === "OnlyBasicRemoteMining") continue;
      const race = plain("WM");
      race.lrts = [lrt.id];
      const factors = populationModifiers(race);
      assert.equal(factors.maxPopNum, 1, lrt.id);
      assert.equal(factors.growthNum, 1, lrt.id);
      assert.deepEqual(factors.applied, [], lrt.id);
    }
  });
});

describe("projectHomeworld", () => {
  it("starts at 45,000 colonists and runs 50 years on a 100% homeworld", () => {
    const series = projectHomeworld({ race: plain(), years: HOMEWORLD_YEARS, startPop: HOMEWORLD_START_POP, startMode: "homeworld" });
    assert.equal(series.length, 51);
    assert.equal(series[0]?.year, 0);
    assert.equal(series[0]?.pop, 45_000);
    assert.equal(series[0]?.maxPop, 1_000_000);
    assert.equal(series[50]?.year, 50);
    assert.equal(series[1]?.pop, 51_750);
  });

  it("keeps the homeworld at 100% when the ranges move", () => {
    const wide = plain("JoAT");
    const narrow = plain("JoAT");
    narrow.lo = [90, 90, 90];
    narrow.hi = [110, 110, 110];
    const left = projectHomeworld({ race: wide, startMode: "homeworld" });
    const right = projectHomeworld({ race: narrow, startMode: "homeworld" });
    assert.equal(left[0]?.maxPop, 1_200_000);
    assert.equal(right[0]?.maxPop, 1_200_000);
    assert.equal(left[50]?.pop, right[50]?.pop);
  });

  it("counts positive habitability below 5% as 5%", () => {
    const series = projectHomeworld({
      race: plain("WM", 20),
      years: 1,
      startPop: 40_000,
      habitability: 1,
      startMode: "preview",
    });
    assert.equal(series[0]?.maxPop, 50_000);
    assert.equal(series[1]?.pop, 40_106);
  });

  it("kills |hab| / 10 percent per year when habitability is negative", () => {
    const series = projectHomeworld({
      race: plain(),
      years: 2,
      startPop: 45_000,
      habitability: -10,
      startMode: "preview",
    });
    assert.equal(series[0]?.maxPop, 0);
    assert.equal(series[1]?.pop, 44_550);
    assert.ok((series[2]?.pop ?? 0) < 44_550);
    const wiped = projectHomeworld({
      race: plain(),
      years: 2,
      startPop: 45_000,
      habitability: -1000,
      startMode: "preview",
    });
    assert.equal(wiped[1]?.pop, 0);
    assert.equal(wiped[2]?.pop, 0);
  });

  it("does not grow past the maximum", () => {
    const series = projectHomeworld({ race: plain("WM", 20), startMode: "homeworld" });
    for (const row of series) assert.ok(row.pop <= row.maxPop);
    const capped = projectHomeworld({
      race: plain("WM", 20),
      years: 1,
      startPop: 4_500_000,
      habitability: 2000,
      startMode: "preview",
    });
    assert.equal(capped[0]?.maxPop, 20_000_000);
    assert.equal(capped[1]?.pop, 20_000_000);
  });

  it("records growth 5, 10, 15, and 20 at years 10, 25, and 50", () => {
    const table: Record<number, { year1: number; year10: number; year25: number; year50: number; ninety: number | null }> = {
      5: { year1: 47_250, year10: 73_295, year25: 152_363, year50: 470_459, ninety: null },
      10: { year1: 49_500, year10: 116_714, year25: 454_288, year50: 963_777, ninety: 43 },
      15: { year1: 51_750, year10: 182_041, year25: 812_208, year50: 999_078, ninety: 29 },
      20: { year1: 54_000, year10: 278_623, year25: 963_853, year50: 999_982, ninety: 22 },
    };
    for (const growth of [5, 10, 15, 20]) {
      const series = projectHomeworld({ race: plain("WM", growth), startMode: "homeworld" });
      const expected = table[growth];
      assert.ok(expected);
      assert.equal(series[1]?.pop, expected.year1, `growth ${growth} year 1`);
      assert.equal(series[10]?.pop, expected.year10, `growth ${growth} year 10`);
      assert.equal(series[25]?.pop, expected.year25, `growth ${growth} year 25`);
      assert.equal(series[50]?.pop, expected.year50, `growth ${growth} year 50`);
      assert.equal(ninetyPercentYear(series), expected.ninety, `growth ${growth} ninety`);
    }
  });

  it("does not change the race or its point total", () => {
    const race = defaultRace();
    const before = balance(race);
    const growth = race.growth;
    projectHomeworld({ race, habitability: -40, startMode: "preview" });
    projectHomeworld({ race, startMode: "homeworld" });
    assert.equal(balance(race), before);
    assert.equal(race.growth, growth);
    assert.equal(race.prt, "JoAT");
  });
});

describe("planet habitability", () => {
  it("is 100% at the centre, 0% on an edge, and negative outside", () => {
    const race = plain();
    assert.equal(planetHabitability(race, [100, 100, 100]), 100);
    assert.equal(planetHabitability(race, [40, 100, 100]), 0);
    assert.ok(planetHabitability(race, [0, 100, 100]) < 0);
    race.imm = [true, true, true];
    assert.equal(planetHabitability(race, [0, 0, 0]), 100);
  });
});

describe("population math stays out of the point rules", () => {
  it("is not imported by the point or validation modules", () => {
    const root = dirname(fileURLToPath(import.meta.url));
    for (const name of ["points.ts", "rules.ts"]) {
      const source = readFileSync(join(root, "../src/race", name), "utf8");
      assert.equal(source.includes("growth.js"), false, name);
      assert.equal(source.includes("projectHomeworld"), false, name);
      assert.equal(source.includes("POPULATION_MODIFIERS"), false, name);
    }
  });
});
