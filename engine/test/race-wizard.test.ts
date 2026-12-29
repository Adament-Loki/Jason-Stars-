import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ABILITY_VALUE,
  GROWTH,
  H_DEFAULT,
  HANDICAP_CAP,
  HE_HAB_IMMUNE,
  HE_HAB_WIDE,
  LRTS,
  LRT_PRICE,
  PACKAGE,
  PRTS,
  PRTS_BY_ID,
  RATE_ESC_BASE,
  TECH3_FACTOR,
  TECH_BASE,
  TECH_FIELDS,
  TRAIT_VALUE,
  balance,
  clusterWeight,
  defaultRace,
  effectiveBaseline,
  escalatedLrt,
  gPrime,
  habGrowthTerm,
  habitableIn,
  handicap,
  habitability,
  innate,
  integCluster,
  packageValue,
  GENERIC_SIGIL_COUNT,
  RACE_ICON_COUNT,
  SIGIL_COUNT,
  RACE_NAME_MAX_LENGTH,
  raceFromJson,
  raceIconId,
  racePortraitIndex,
  racePublicSummary,
  raceSigilIndex,
  raceToJson,
  sigilId,
  techCurve,
  terms,
  traitValue,
  validate,
  type PrtId,
  type Race,
} from "../src/race/index.js";

const JOAT_JSON = {
  name: "New race",
  prt: "JoAT",
  lo: [40, 40, 40],
  hi: [160, 160, 160],
  imm: [false, false, false],
  growth: 15,
  col: 10,
  fout: 10,
  fcost: 10,
  fop: 10,
  mout: 10,
  mcost: 5,
  mop: 10,
  ge: false,
  ar_res: 10,
  tech: [3, 3, 5, 5, 3, 3],
  rates: [1, 1, 1, 1, 1, 1],
  lrts: ["AdvancedMinefields"],
  exp_tech3: false,
  handicap_use: "SurfaceMinerals",
};

function centred(width: number, growth: number, prt: PrtId = "JoAT"): Race {
  const race = defaultRace(prt);
  const lo = 100 - Math.floor(width / 2);
  const hi = lo + width;
  race.lo = [lo, lo, lo];
  race.hi = [hi, hi, hi];
  race.growth = growth;
  return race;
}

describe("16.1 constants and tables", () => {
  it("matches the habitat constants and cluster integral", () => {
    assert.equal(H_DEFAULT, 49172);
    assert.equal(integCluster(0, 200), 300);
    assert.equal(clusterWeight(0), 1);
    assert.equal(clusterWeight(50), 1.5);
    assert.equal(clusterWeight(100), 2);
    assert.equal(clusterWeight(200), 1);
    assert.equal(habitableIn(243000), 1);
    assert.equal(habitableIn(H_DEFAULT), 5);
    assert.equal(habitableIn(0), 0);
  });

  it("matches g', tech curve, LRT prices, pools, baselines, and baked LRTs", () => {
    const expectedGrowth = [
      [1, 21000],
      [2, 16800],
      [3, 12600],
      [4, 8400],
      [5, 4200],
      [7, 3600],
      [9, 2250],
      [11, 600],
      [13, 225],
      [15, 0],
      [17, 0],
      [19, 0],
      [21, 0],
      [24, 0],
      [27, 0],
      [30, 0],
      [33, 0],
      [36, 0],
      [39, 0],
      [45, 0],
    ];
    assert.equal(GROWTH.length, 20);
    for (let growth = 1; growth <= 20; growth += 1) {
      const row = expectedGrowth[growth - 1];
      assert.ok(row);
      assert.deepEqual(gPrime(growth), { gp: row[0], refund: row[1] });
    }
    assert.deepEqual(
      [-3, -2, -1, 0, 1, 2, 3].map((step) => techCurve(step)),
      [-350, -150, -50, 0, 50, 150, 350],
    );
    assert.equal(LRTS.length, 17);
    assert.deepEqual(
      Object.fromEntries(LRTS.map((row) => [row.id, row.price])),
      {
        ImprovedFuelEfficiency: 100,
        NoRamScoopEngines: -75,
        AdvancedTerraforming: 150,
        CheapEngines: -75,
        AdvancedRemoteMining: 75,
        OnlyBasicRemoteMining: 0,
        AdvancedStarbases: 100,
        NoPenetratingSensors: -100,
        GeneralizedResearch: -50,
        UltimateRecycling: 75,
        BleedingEdgeTechnology: -25,
        MineralAlchemy: 50,
        RegeneratingShields: -25,
        AdvancedMinefields: 100,
        NoConventionalBombs: -75,
        NoCapitalShipMissiles: -75,
        AdvancedCapitalShips: 100,
      },
    );
    assert.deepEqual(LRT_PRICE, Object.fromEntries(LRTS.map((row) => [row.id, row.price])));
    assert.deepEqual(
      Object.fromEntries(PRTS.map((id) => [id, PRTS_BY_ID[id].pool])),
      { HE: 1200, AR: 1200, JoAT: 300, IL: 300, WM: 300 },
    );
    assert.deepEqual(PRTS_BY_ID.HE.baseline, [1, 1, 1, 1, 1, 1]);
    assert.deepEqual(PRTS_BY_ID.AR.baseline, [1, 1, 1, 1, 1, 1]);
    assert.deepEqual(PRTS_BY_ID.JoAT.baseline, [3, 3, 5, 5, 3, 3]);
    assert.deepEqual(PRTS_BY_ID.IL.baseline, [1, 1, 1, 1, 1, 6]);
    assert.deepEqual(PRTS_BY_ID.WM.baseline, [4, 6, 1, 1, 1, 1]);
    assert.deepEqual(PRTS_BY_ID.HE.baked, []);
    assert.deepEqual(PRTS_BY_ID.AR.baked, []);
    assert.deepEqual(PRTS_BY_ID.JoAT.baked, ["AdvancedMinefields"]);
    assert.deepEqual(PRTS_BY_ID.IL.baked, ["AdvancedStarbases", "AdvancedTerraforming"]);
    assert.deepEqual(PRTS_BY_ID.WM.baked, []);
  });

  it("matches ability, package, and V totals", () => {
    assert.deepEqual(ABILITY_VALUE, { HE: 675, AR: 250, JoAT: 550, IL: 520, WM: 525 });
    assert.deepEqual(PACKAGE, { HE: -900, AR: -900, JoAT: 400, IL: -125, WM: -200 });
    assert.deepEqual(TRAIT_VALUE, { HE: -225, AR: -650, JoAT: 950, IL: 395, WM: 325 });
    for (const id of PRTS) {
      const points = PRTS_BY_ID[id].abilities.reduce((sum, ability) => sum + ability.points, 0);
      assert.equal(points, ABILITY_VALUE[id]);
      assert.equal(packageValue(id), PACKAGE[id]);
      assert.equal(traitValue(id), TRAIT_VALUE[id]);
      for (const level of PRTS_BY_ID[id].baseline) assert.ok(level >= 1);
    }
    assert.equal(TECH3_FACTOR, 1);
    assert.equal(TECH_BASE, 50);
    assert.equal(RATE_ESC_BASE, 150);
    assert.equal(HANDICAP_CAP, 50);
    assert.equal(HE_HAB_WIDE, 0.87);
    assert.equal(HE_HAB_IMMUNE, 0.82);
  });
});

describe("16.2 default races", () => {
  it("opens each PRT at its pool with habitat term 0 and no errors", () => {
    for (const id of PRTS) {
      const race = defaultRace(id);
      assert.equal(PRTS_BY_ID[id].pool, { HE: 1200, AR: 1200, JoAT: 300, IL: 300, WM: 300 }[id]);
      assert.equal(habGrowthTerm(race), 0);
      assert.equal(balance(race), PRTS_BY_ID[id].pool);
      assert.deepEqual(validate(race), []);
    }
  });

  it("gives each default PRT a distinct portrait and sigil", () => {
    const portraits = new Set<number>();
    const sigils = new Set<number>();
    for (const id of PRTS) {
      const summary = racePublicSummary(defaultRace(id));
      portraits.add(summary.portrait);
      sigils.add(summary.sigil);
    }
    assert.equal(portraits.size, PRTS.length);
    assert.equal(sigils.size, PRTS.length);
  });

  it("loads the JoAT default JSON", () => {
    const race = raceFromJson(JOAT_JSON);
    assert.equal(race.plural, "New races");
    assert.equal(race.icon, 0);
    assert.equal(balance(race), 300);
    assert.deepEqual(validate(race), []);
  });
});

describe("16.3 habitability and growth", () => {
  const bands: Array<[number, number, number, number, number, number]> = [
    [40, 12251, 1988, 531, 463, 361],
    [70, 22548, 1964, 460, 334, 145],
    [100, 37099, 1931, 358, 151, -158],
    [120, 49172, 1903, 274, 0, -411],
    [150, 69778, 1855, 130, -258, -842],
    [200, 104044, 1775, -108, -688, -1558],
  ];

  for (const [width, score, at5, at10, at15, at20] of bands) {
    it(`width ${width} centred`, () => {
      const sample = centred(width, 15);
      assert.equal(habitability(sample), score);
      assert.equal(habGrowthTerm(centred(width, 5)), at5);
      assert.equal(habGrowthTerm(centred(width, 10)), at10);
      assert.equal(habGrowthTerm(centred(width, 15)), at15);
      assert.equal(habGrowthTerm(centred(width, 20)), at20);
    });
  }

  it("scores immunity and a two-click widen", () => {
    const wide = centred(122, 15);
    assert.equal(habGrowthTerm(wide), -16);
    assert.equal(habGrowthTerm(centred(120, 15)) - habGrowthTerm(wide), 16);
    const one = centred(120, 15);
    one.imm = [true, false, false];
    assert.equal(habGrowthTerm(one), -417);
    const three = centred(120, 15);
    three.imm = [true, true, true];
    assert.equal(habGrowthTerm(three), -2432);
  });

  it("matches the published innate totals", () => {
    const rows: Array<[number, number, number, boolean, boolean]> = [
      [40, 24502696517, 12251, false, false],
      [70, 45097790344, 22548, false, false],
      [100, 74198995457, 37099, false, false],
      [120, 98344799820, 49172, false, false],
      [150, 139557358912, 69778, false, false],
      [200, 208088264379, 104044, false, false],
    ];
    for (const [width, total, score] of rows) {
      const race = centred(width, 15);
      assert.equal(innate(race), total);
      assert.equal(Math.floor(total / 2_000_000), score);
    }
    const immune = centred(120, 15);
    immune.imm = [true, false, false];
    assert.equal(innate(immune), 164811879144);
    const all = centred(120, 15);
    all.imm = [true, true, true];
    assert.equal(innate(all), 486000000000);
  });
});

describe("5.3 Hyper Expansion habitat", () => {
  function heCase(width: number, immune: boolean) {
    const normal = centred(width, 15, "JoAT");
    const he = centred(width, 15, "HE");
    const normal20 = centred(width, 20, "JoAT");
    const he20 = centred(width, 20, "HE");
    if (immune) {
      for (const race of [normal, he, normal20, he20]) {
        race.lo = [40, 40, 40];
        race.hi = [160, 160, 160];
        race.imm = [true, false, false];
      }
    }
    return {
      he: habGrowthTerm(he),
      normal: habGrowthTerm(normal),
      heCost: habGrowthTerm(he) - habGrowthTerm(he20),
      normalCost: habGrowthTerm(normal) - habGrowthTerm(normal20),
    };
  }

  it("matches the relief table", () => {
    assert.deepEqual(heCase(40, false), { he: 452, normal: 463, heCost: 109, normalCost: 102 });
    assert.deepEqual(heCase(120, false), { he: 0, normal: 0, heCost: 411, normalCost: 411 });
    assert.deepEqual(heCase(200, false), { he: -597, normal: -688, heCost: 810, normalCost: 870 });
    assert.deepEqual(heCase(120, true), { he: -374, normal: -417, heCost: 661, normalCost: 689 });
  });

  it("is monotonically non-increasing in width, and low growth uses the doubled refund", () => {
    let previous = habGrowthTerm(centred(40, 15, "HE"));
    for (let width = 41; width <= 200; width += 1) {
      const next = habGrowthTerm(centred(width, 15, "HE"));
      assert.ok(next <= previous, `HE width ${width} term ${next} rose above ${previous}`);
      previous = next;
    }
    assert.equal(habGrowthTerm(centred(120, 5, "HE")), 503);
    assert.equal(habGrowthTerm(centred(120, 5, "JoAT")), 1903);
    assert.equal(habGrowthTerm(centred(120, 1, "HE")), 6194);
    assert.equal(habGrowthTerm(centred(120, 20, "HE")), -411);
  });
});

describe("16.4 economy, research, and exploits", () => {
  it("applies the listed deltas from the default balance", () => {
    const cases: Array<[PrtId, (race: Race) => void, number]> = [
      ["JoAT", (race) => {
        race.col = 11;
      }, 40],
      ["JoAT", (race) => {
        race.col = 12;
      }, 120],
      ["JoAT", (race) => {
        race.col = 8;
      }, -120],
      ["JoAT", (race) => {
        race.fop = 8;
      }, -45],
      ["JoAT", (race) => {
        race.fop = 12;
      }, 45],
      ["JoAT", (race) => {
        race.mop = 8;
      }, -30],
      ["JoAT", (race) => {
        race.mop = 12;
      }, 30],
      ["JoAT", (race) => {
        race.fcost = 12;
        race.mout = 9;
      }, 105],
      ["AR", (race) => {
        race.ar_res = 8;
      }, -300],
      ["AR", (race) => {
        race.ar_res = 12;
      }, 300],
      ["AR", (race) => {
        race.fout = 15;
        race.mout = 25;
        race.ge = true;
      }, 0],
      ["WM", (race) => {
        race.tech[2] = 2;
      }, -50],
      ["WM", (race) => {
        race.tech[2] = 4;
      }, -350],
      ["IL", (race) => {
        race.tech[5] = 3;
      }, 350],
      ["JoAT", (race) => {
        race.rates = [2, 2, 2, 0, 0, 0];
      }, 0],
      ["JoAT", (race) => {
        race.rates = [2, 2, 2, 2, 2, 2];
      }, 3150],
      ["WM", (race) => {
        race.rates[2] = 2;
        race.exp_tech3 = true;
        race.tech[2] = 3;
      }, 0],
      ["JoAT", (race) => {
        race.rates[0] = 2;
        race.exp_tech3 = true;
        race.tech[0] = 4;
      }, 100],
      ["HE", (race) => {
        race.rates = [2, 2, 2, 2, 2, 2];
        race.exp_tech3 = true;
        race.tech = [3, 3, 3, 3, 3, 3];
      }, 3150],
      ["JoAT", (race) => {
        race.lrts = ["AdvancedMinefields", "OnlyBasicRemoteMining"];
      }, 0],
    ];
    for (const [prt, edit, delta] of cases) {
      const race = defaultRace(prt);
      const before = balance(race);
      edit(race);
      if (prt === "HE" && delta === 3150 && race.exp_tech3) {
        const without = defaultRace("HE");
        without.tech = [3, 3, 3, 3, 3, 3];
        assert.equal(balance(race) - balance(without), 3150);
      } else {
        assert.equal(balance(race) - before, delta);
      }
    }
    assert.equal(terms(defaultRace("JoAT")).some((row) => row.label === "PRT price"), false);
  });

  it("raises the effective baseline only for expensive fields", () => {
    const joat = defaultRace("JoAT");
    joat.rates[0] = 2;
    joat.exp_tech3 = true;
    assert.equal(effectiveBaseline(joat)[0], 4);
    const wm = defaultRace("WM");
    wm.rates[2] = 2;
    wm.exp_tech3 = true;
    assert.equal(effectiveBaseline(wm)[2], 3);
  });
});

describe("16.5 worked races", () => {
  const examples: Array<{
    json: unknown;
    terms: Array<[string, number]>;
    balance: number;
    handicap: [number, string, string];
    errors?: string[];
  }> = [
    {
      json: {
        name: "HE: wide radiation, 18% growth, five fields to 3",
        prt: "HE",
        lo: [40, 40, 30],
        hi: [160, 160, 170],
        imm: [false, false, false],
        growth: 18,
        col: 10,
        fout: 10,
        fcost: 10,
        fop: 10,
        mout: 10,
        mcost: 5,
        mop: 10,
        ge: false,
        ar_res: 10,
        tech: [3, 3, 3, 3, 3, 1],
        rates: [1, 1, 1, 1, 1, 1],
        lrts: ["ImprovedFuelEfficiency"],
        exp_tech3: false,
        handicap_use: "Factories",
      },
      terms: [
        ["Starting pool (HE)", 1200],
        ["Habitat and growth vs default", -270],
        ["Starting tech vs PRT baseline", -750],
        ["LRTs vs PRT package", -100],
      ],
      balance: 80,
      errors: ["name longer than 32"],
      handicap: [50, "Factories", "10 factories"],
    },
    {
      json: {
        name: "AR: starbase economy",
        prt: "AR",
        lo: [40, 40, 40],
        hi: [160, 160, 160],
        imm: [false, false, false],
        growth: 15,
        col: 10,
        fout: 10,
        fcost: 10,
        fop: 10,
        mout: 10,
        mcost: 5,
        mop: 10,
        ge: false,
        ar_res: 8,
        tech: [3, 3, 3, 3, 3, 3],
        rates: [1, 1, 1, 1, 1, 1],
        lrts: ["AdvancedStarbases", "UltimateRecycling"],
        exp_tech3: false,
        handicap_use: "Mines",
      },
      terms: [
        ["Starting pool (AR)", 1200],
        ["AltRealityResources", -300],
        ["Starting tech vs PRT baseline", -900],
        ["LRTs vs PRT package", -193],
      ],
      balance: -193,
      errors: ["balance below 0"],
      handicap: [0, "SurfaceMinerals", "0 kT surface minerals"],
    },
    {
      json: {
        name: "JoAT: drop minefields, add recycling",
        prt: "JoAT",
        lo: [40, 40, 40],
        hi: [160, 160, 160],
        imm: [false, false, false],
        growth: 17,
        col: 10,
        fout: 10,
        fcost: 10,
        fop: 10,
        mout: 10,
        mcost: 5,
        mop: 10,
        ge: false,
        ar_res: 10,
        tech: [3, 3, 6, 5, 3, 3],
        rates: [1, 1, 1, 1, 1, 1],
        lrts: ["UltimateRecycling", "BleedingEdgeTechnology"],
        exp_tech3: false,
        handicap_use: "MineralConcentrations",
      },
      terms: [
        ["Starting pool (JoAT)", 300],
        ["Habitat and growth vs default", -137],
        ["Starting tech vs PRT baseline", -50],
        ["LRTs vs PRT package", 50],
      ],
      balance: 163,
      errors: ["name longer than 32"],
      handicap: [50, "MineralConcentrations", "+25 on the lowest concentration, +13 on all"],
    },
    {
      json: {
        name: "IL: sell terraforming, buy growth",
        prt: "IL",
        lo: [40, 40, 40],
        hi: [160, 160, 160],
        imm: [false, false, false],
        growth: 18,
        col: 10,
        fout: 10,
        fcost: 10,
        fop: 10,
        mout: 10,
        mcost: 5,
        mop: 10,
        ge: false,
        ar_res: 10,
        tech: [3, 2, 1, 1, 1, 6],
        rates: [1, 1, 1, 1, 1, 1],
        lrts: ["AdvancedStarbases"],
        exp_tech3: false,
        handicap_use: "Defenses",
      },
      terms: [
        ["Starting pool (IL)", 300],
        ["Habitat and growth vs default", -205],
        ["Starting tech vs PRT baseline", -200],
        ["LRTs vs PRT package", 175],
      ],
      balance: 70,
      errors: ["name longer than 32"],
      handicap: [50, "Defenses", "5 defenses"],
    },
    {
      json: {
        name: "WM: Propulsion 3, capital hulls",
        prt: "WM",
        lo: [40, 40, 40],
        hi: [160, 160, 160],
        imm: [false, false, false],
        growth: 15,
        col: 10,
        fout: 10,
        fcost: 10,
        fop: 10,
        mout: 10,
        mcost: 5,
        mop: 10,
        ge: false,
        ar_res: 10,
        tech: [4, 6, 3, 1, 1, 1],
        rates: [1, 1, 1, 1, 1, 1],
        lrts: ["AdvancedCapitalShips", "NoConventionalBombs"],
        exp_tech3: false,
        handicap_use: "Factories",
      },
      terms: [
        ["Starting pool (WM)", 300],
        ["Starting tech vs PRT baseline", -150],
        ["LRTs vs PRT package", -25],
      ],
      balance: 125,
      handicap: [50, "Factories", "10 factories"],
    },
  ];

  for (const example of examples) {
    it(String((example.json as { name: string }).name), () => {
      const race = raceFromJson(example.json);
      assert.deepEqual(validate(race), example.errors ?? []);
      assert.deepEqual(
        terms(race).map((row) => [row.label, row.points]),
        example.terms,
      );
      assert.equal(balance(race), example.balance);
      const bought = handicap(race);
      assert.deepEqual([bought.points, bought.use, bought.result], example.handicap);
    });
  }
});

describe("11 LRT escalation and 12 handicap", () => {
  it("matches escalated totals and baked refunds", () => {
    const rows: Array<[string[], number]> = [
      [["ImprovedFuelEfficiency"], 100],
      [["ImprovedFuelEfficiency", "UltimateRecycling"], 193],
      [["ImprovedFuelEfficiency", "UltimateRecycling", "MineralAlchemy"], 268],
      [["NoPenetratingSensors"], -100],
      [["NoPenetratingSensors", "CheapEngines"], -156],
      [["NoPenetratingSensors", "OnlyBasicRemoteMining"], -100],
      [["NoPenetratingSensors", "CheapEngines", "NoRamScoopEngines", "GeneralizedResearch"], -206],
      [["AdvancedStarbases", "AdvancedTerraforming"], 275],
      [["AdvancedStarbases"], 100],
      [["AdvancedTerraforming"], 150],
      [["AdvancedMinefields"], 100],
    ];
    for (const [names, value] of rows) assert.equal(escalatedLrt(names), value);

    const joat = defaultRace("JoAT");
    joat.lrts = [];
    assert.equal(balance(joat) - 300, 100);
    const dropTerra = defaultRace("IL");
    dropTerra.lrts = ["AdvancedStarbases"];
    assert.equal(balance(dropTerra) - 300, 175);
    const dropBase = defaultRace("IL");
    dropBase.lrts = ["AdvancedTerraforming"];
    assert.equal(balance(dropBase) - 300, 125);
    const dropBoth = defaultRace("IL");
    dropBoth.lrts = [];
    assert.equal(balance(dropBoth) - 300, 275);
  });

  it("converts leftover points and falls AR mines back to surface minerals", () => {
    const joat = defaultRace("JoAT");
    for (const [use, result] of [
      ["SurfaceMinerals", "500 kT surface minerals"],
      ["MineralConcentrations", "+25 on the lowest concentration, +13 on all"],
      ["Mines", "25 mines"],
      ["Factories", "10 factories"],
      ["Defenses", "5 defenses"],
    ] as const) {
      joat.handicap_use = use;
      const bought = handicap(joat);
      assert.deepEqual([bought.points, bought.use, bought.result], [50, use, result]);
    }
    const ar = defaultRace("AR");
    ar.handicap_use = "Mines";
    const bought = handicap(ar);
    assert.deepEqual([bought.points, bought.use, bought.result], [50, "SurfaceMinerals", "500 kT surface minerals"]);
  });
});

describe("16.6 validation, boundaries, and properties", () => {
  it("returns the section 13 messages", () => {
    const low = defaultRace("JoAT");
    low.lo = [-5, 40, 40];
    assert.deepEqual(validate(low), ["axis 0 out of 0..200"]);

    const narrow = defaultRace("JoAT");
    narrow.lo = [100, 40, 40];
    narrow.hi = [120, 160, 160];
    assert.deepEqual(validate(narrow), ["axis 0 narrower than 40"]);

    const growth = defaultRace("JoAT");
    growth.growth = 0;
    assert.deepEqual(validate(growth), ["growth 1..20"]);

    const weapons = defaultRace("WM");
    weapons.tech[1] = 7;
    assert.deepEqual(validate(weapons), ["Weapons tech must be 0-6"]);

    const duplicate = defaultRace("JoAT");
    duplicate.lrts = ["AdvancedMinefields", "AdvancedMinefields"];
    assert.deepEqual(validate(duplicate), ["unknown or duplicate LRT"]);

    const forbidden = defaultRace("WM");
    forbidden.lrts = ["AdvancedMinefields"];
    assert.deepEqual(validate(forbidden), ["WM cannot take AdvancedMinefields"]);

    const resources = defaultRace("AR");
    resources.ar_res = 6;
    assert.deepEqual(validate(resources), ["AltRealityResources out of range"]);

    const overspent = defaultRace("JoAT");
    overspent.tech = [6, 6, 5, 5, 3, 3];
    assert.deepEqual(validate(overspent), ["balance below 0"]);

    for (const id of PRTS) assert.deepEqual(validate(defaultRace(id)), []);
  });

  it("accepts tech extremes and rejects one step past them", () => {
    const wmWeapons = defaultRace("WM");
    wmWeapons.tech[1] = 3;
    assert.deepEqual(validate(wmWeapons), []);
    wmWeapons.tech[1] = 6;
    assert.deepEqual(validate(wmWeapons), []);
    const wmProp = defaultRace("WM");
    wmProp.tech[2] = 0;
    assert.deepEqual(validate(wmProp), []);
    wmProp.tech[2] = 4;
    assert.equal(
      validate(wmProp).includes("Propulsion tech must stay within 3 levels of 1 (0-6)"),
      false,
    );
    assert.deepEqual(validate(wmProp), ["balance below 0"]);
    const he = defaultRace("HE");
    he.tech[0] = 4;
    assert.deepEqual(validate(he), []);
    he.tech[0] = 5;
    assert.deepEqual(validate(he), []);
    he.tech[0] = 7;
    assert.deepEqual(validate(he), ["Energy tech must be 0-6", "balance below 0"]);
    const il = defaultRace("IL");
    il.tech[5] = 7;
    assert.deepEqual(validate(il), ["Biotechnology tech must be 0-6"]);
  });

  it("enforces width 40, accepts a full axis, and skips immune axes", () => {
    const exact = centred(40, 15);
    assert.deepEqual(validate(exact), []);
    const tooNarrow = centred(39, 15);
    assert.deepEqual(validate(tooNarrow), [
      "axis 0 narrower than 40",
      "axis 1 narrower than 40",
      "axis 2 narrower than 40",
    ]);
    const full = centred(200, 15, "HE");
    assert.deepEqual(validate(full), []);
    const immune = defaultRace("JoAT");
    immune.lo = [-5, 40, 40];
    immune.hi = [10, 160, 160];
    immune.imm = [true, false, false];
    immune.growth = 1;
    const errors = validate(immune);
    assert.equal(errors.some((error) => error.startsWith("axis ")), false);
  });

  it("caps handicap at 50, keeps a small balance, and gives nothing when overspent", () => {
    assert.equal(handicap(defaultRace("JoAT")).points, 50);
    const small = defaultRace("JoAT");
    small.ge = true;
    small.mout = 12;
    small.fcost = 8;
    small.fop = 9;
    small.mop = 9;
    assert.equal(balance(small), 20);
    assert.equal(handicap(small).points, 20);
    const broke = defaultRace("JoAT");
    broke.tech = [6, 6, 5, 5, 3, 3];
    assert.ok(balance(broke) < 0);
    assert.equal(handicap(broke).points, 0);
    assert.deepEqual(validate(broke), ["balance below 0"]);
  });

  it("round-trips JSON and ignores a stored balance", () => {
    const original = raceFromJson({
      name: "HE: wide radiation, 18% growth, five fields to 3",
      plural: "Expander",
      icon: 4,
      prt: "HE",
      lo: [40, 40, 30],
      hi: [160, 160, 170],
      imm: [false, false, false],
      growth: 18,
      col: 10,
      fout: 10,
      fcost: 10,
      fop: 10,
      mout: 10,
      mcost: 5,
      mop: 10,
      ge: false,
      ar_res: 10,
      tech: [3, 3, 3, 3, 3, 1],
      rates: [1, 1, 1, 1, 1, 1],
      lrts: ["ImprovedFuelEfficiency"],
      exp_tech3: false,
      handicap_use: "Factories",
      balance: 1,
    });
    const encoded = raceToJson(original);
    assert.equal("balance" in encoded, false);
    const loaded = raceFromJson({ ...encoded, balance: 99999 });
    assert.deepEqual(raceToJson(loaded), encoded);
    assert.equal(balance(loaded), balance(original));
    assert.equal(balance(loaded), 80);
    for (const field of TECH_FIELDS) assert.equal(typeof field, "string");
  });

  it("falls back to the first portrait when a saved icon is out of range", () => {
    assert.equal(RACE_ICON_COUNT, 25);
    assert.equal(raceIconId(0), "race-01");
    assert.equal(raceIconId(24), "race-25");
    const saved = raceFromJson({ ...JOAT_JSON, icon: 40 });
    assert.equal(saved.icon, 40);
    assert.equal(raceIconId(saved.icon), "race-01");
    assert.equal(raceIconId(-1), "race-01");
    assert.equal(raceIconId(8.5), "race-01");
    assert.equal(raceIconId(Number.NaN), "race-01");
    const encoded = raceToJson(saved);
    assert.equal(encoded.icon, 40);
    assert.equal(raceIconId(raceFromJson(encoded).icon), "race-01");
  });

  it("does not depend on LRT order, rate order, or toggling a baked trait", () => {
    const names = ["NoPenetratingSensors", "CheapEngines", "ImprovedFuelEfficiency", "UltimateRecycling", "MineralAlchemy"];
    const forward = escalatedLrt(names);
    assert.equal(escalatedLrt([...names].reverse()), forward);
    const joat = defaultRace("JoAT");
    joat.lrts = [...names];
    const before = balance(joat);
    joat.lrts = [...names].reverse();
    assert.equal(balance(joat), before);

    const rated = defaultRace("HE");
    rated.rates = [0, 2, 1, 2, 0, 1];
    const ratedBalance = balance(rated);
    rated.rates = [2, 0, 0, 1, 1, 2];
    assert.equal(balance(rated), ratedBalance);

    const baked = defaultRace("JoAT");
    const start = balance(baked);
    baked.lrts = [];
    baked.lrts = ["AdvancedMinefields"];
    assert.equal(balance(baked), start);

    let previous = habGrowthTerm(centred(40, 15, "JoAT"));
    for (let width = 41; width <= 200; width += 1) {
      const next = habGrowthTerm(centred(width, 15, "JoAT"));
      assert.ok(next <= previous, `width ${width} term ${next} rose above ${previous}`);
      previous = next;
    }
  });

  it("keeps a long name and refuses it until it is shortened", () => {
    assert.equal(RACE_NAME_MAX_LENGTH, 32);
    const name = "n".repeat(33);
    const plural = "p".repeat(40);
    const loaded = raceFromJson({ ...JOAT_JSON, name, plural });
    assert.equal(loaded.name, name);
    assert.equal(loaded.plural, plural);
    assert.equal(raceToJson(loaded).name, name);
    assert.equal(raceToJson(loaded).plural, plural);
    const errors = validate(loaded);
    assert.equal(errors.includes("name longer than 32"), true);
    assert.equal(errors.includes("plural longer than 32"), true);
    loaded.name = name.slice(0, 32);
    loaded.plural = plural.slice(0, 32);
    assert.equal(
      validate(loaded).some((error) => error.includes("longer than")),
      false,
    );
  });

  it("loads an old icon as the portrait and a null sigil that follows it", () => {
    const loaded = raceFromJson({ ...JOAT_JSON, icon: 4, note: "ignored" });
    assert.equal(loaded.icon, 4);
    assert.equal(loaded.portrait, 4);
    assert.equal(loaded.sigil, null);
    assert.equal(racePortraitIndex(loaded.portrait), 4);
    assert.equal(raceSigilIndex(loaded.sigil, loaded.portrait), 4);
    assert.equal("note" in raceToJson(loaded), false);
    const saved = raceToJson(loaded);
    assert.equal(saved.icon, 4);
    assert.equal(saved.portrait, 4);
    assert.equal(saved.sigil, null);
  });

  it("writes icon equal to portrait and keeps an overridden sigil", () => {
    const loaded = raceFromJson({ ...JOAT_JSON, icon: 1, portrait: 4, sigil: 7 });
    assert.equal(loaded.icon, 1);
    assert.equal(loaded.portrait, 4);
    assert.equal(loaded.sigil, 7);
    loaded.portrait = 5;
    assert.equal(raceSigilIndex(loaded.sigil, loaded.portrait), 7);
    const saved = raceToJson(loaded);
    assert.equal(saved.icon, 5);
    assert.equal(saved.portrait, 5);
    assert.equal(saved.sigil, 7);
    loaded.sigil = null;
    assert.equal(raceSigilIndex(loaded.sigil, loaded.portrait), 5);
    assert.equal(raceToJson(loaded).icon, loaded.portrait);
  });

  it("maps sigil ids and falls back when an index is out of range", () => {
    assert.equal(RACE_ICON_COUNT, 25);
    assert.equal(GENERIC_SIGIL_COUNT, 20);
    assert.equal(SIGIL_COUNT, 45);
    assert.equal(sigilId(0), "race-01");
    assert.equal(sigilId(24), "race-25");
    assert.equal(sigilId(25), "generic-01");
    assert.equal(sigilId(44), "generic-20");
    assert.equal(sigilId(45), "race-01");
    assert.equal(sigilId(-1), "race-01");
    assert.equal(sigilId(1.5), "race-01");
    assert.equal(racePortraitIndex(0), 0);
    assert.equal(racePortraitIndex(24), 24);
    assert.equal(racePortraitIndex(40), 0);
    assert.equal(racePortraitIndex(-1), 0);
    assert.equal(raceSigilIndex(null, 4), 4);
    assert.equal(raceSigilIndex(null, 40), 0);
    assert.equal(raceSigilIndex(7, 4), 7);
    assert.equal(raceSigilIndex(25, 4), 25);
    assert.equal(raceSigilIndex(44, 4), 44);
    assert.equal(raceSigilIndex(45, 4), 4);
    assert.equal(raceSigilIndex(8.5, 4), 4);
    assert.equal(raceSigilIndex(-1, 7), 7);
    assert.equal(raceSigilIndex(45, 40), 0);
  });
});
