import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { BattlePlan, BattleSetup } from "@jason-stars/contracts";
import {
  anchorsFor,
  applyArmorDamage,
  beamDamageAtDistance,
  buildDesign,
  buildHostility,
  defaultBattleConfig,
  fromLegacy,
  getMovesForRound,
  parityBattleConfig,
  runBattle,
  starsMq,
  toLegacy,
  torpedoAccuracy,
  validatePlan,
  type DesignCatalog,
} from "../src/battle/index.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8"));
}

const speeds: Record<string, number[]> = {
  "0.75": [1, 1, 0, 1],
  "1": [1, 1, 1, 1],
  "1.25": [2, 1, 1, 1],
  "1.5": [2, 1, 2, 1],
  "1.75": [2, 2, 1, 2],
  "2": [2, 2, 2, 2],
  "2.25": [3, 2, 2, 2],
  "2.5": [3, 2, 3, 2],
};

describe("battle movement schedule", () => {
  for (const [label, pattern] of Object.entries(speeds)) {
    it(`speed ${label} follows the bit method`, () => {
      const mq = Math.round(Number(label) * 4);
      const got = [0, 1, 2, 3].map((round) => getMovesForRound(mq - 2, round));
      assert.deepEqual(got, pattern);
    });
  }

  it("extends to four squares at 16 mq", () => {
    assert.deepEqual([0, 1, 2, 3].map((round) => getMovesForRound(14, round)), [4, 4, 4, 4]);
  });
});

describe("battle anchors", () => {
  it("scales the two-player Stars! anchors onto 20×20", () => {
    assert.deepEqual(anchorsFor(2, 20, 20), [[2, 8], [17, 11]]);
  });

  it("keeps the unscaled table on a 10×10 board", () => {
    assert.deepEqual(anchorsFor(2, 10, 10), [[1, 4], [8, 5]]);
    assert.equal(anchorsFor(20, 10, 10).length, 20);
  });
});

describe("stars battle speed", () => {
  const limits = { minMq: 2, maxMq: 16, starbase: false, warMonger: false, movementBonus: 0 };

  it("matches the worked examples", () => {
    assert.equal(starsMq({ ...limits, idealSpeed: 5, mass: 8, numEngines: 1 }), 3);
    assert.equal(starsMq({ ...limits, idealSpeed: 10, mass: 560, numEngines: 4 }), 6);
    assert.equal(starsMq({ ...limits, idealSpeed: 7, mass: 20, numEngines: 1 }), 5);
    assert.equal(starsMq({ ...limits, idealSpeed: 10, movementBonus: 4, warMonger: true, mass: 40, numEngines: 2 }), 14);
    assert.equal(starsMq({ ...limits, idealSpeed: 10, movementBonus: 8, warMonger: true, mass: 40, numEngines: 2 }), 16);
    assert.equal(starsMq({ ...limits, idealSpeed: 10, mass: 100, numEngines: 0 }), 0);
    assert.equal(starsMq({ ...limits, idealSpeed: 10, mass: 100, numEngines: 1, starbase: true }), 0);
  });
});

describe("hostility", () => {
  const enemies: BattlePlan = {
    schemaVersion: 1,
    id: "default",
    name: "Default",
    targets: [{ class: "armed" }],
    tactic: "maximizeDamageRatio",
    attackWho: "enemies",
  };
  const nobody: BattlePlan = { ...enemies, id: "run", attackWho: "nobody", targets: [{ class: "none" }], tactic: "disengage" };
  const armed = { armed: true, starbase: false, plan: enemies };

  it("does not let a starbase start a battle", () => {
    const result = buildHostility({
      players: [1, 2],
      fleets: [{ owner: 1, armed: true, starbase: true, plan: enemies }],
      starbaseCanInitiate: false,
    });
    assert.equal(result.fight, false);
  });

  it("lets a friend join, and keeps a player out when two friends fight", () => {
    const onlyEachOther: BattlePlan = { ...enemies, attackWho: { players: [3] } };
    const onlyTwo: BattlePlan = { ...enemies, attackWho: { players: [2] } };
    const joined = buildHostility({
      players: [1, 2, 3],
      relations: [
        { a: 1, b: 2, status: "friend" },
        { a: 1, b: 3, status: "enemy" },
      ],
      fleets: [
        { owner: 1, armed: true, starbase: false, plan: nobody },
        { owner: 2, armed: true, starbase: false, plan: onlyEachOther },
        { owner: 3, armed: true, starbase: false, plan: onlyTwo },
      ],
      starbaseCanInitiate: false,
    });
    assert.equal(joined.fight, true);
    assert.deepEqual([...(joined.hostility.get(1) ?? [])].sort(), [3]);
    assert.equal(joined.hostility.get(3)?.has(1), false);

    const aside = buildHostility({
      players: [1, 2, 3],
      relations: [
        { a: 1, b: 2, status: "friend" },
        { a: 1, b: 3, status: "friend" },
        { a: 2, b: 3, status: "enemy" },
      ],
      fleets: [
        { owner: 1, ...armed },
        { owner: 2, ...armed },
        { owner: 3, ...armed },
      ],
      starbaseCanInitiate: false,
    });
    assert.equal(aside.hostility.get(1)?.size, 0);
    assert.equal(aside.hostility.get(2)?.has(3), true);
  });
});

describe("weapon math", () => {
  it("drops a 100-point beam by about 7 percent at two thirds range", () => {
    assert.equal(beamDamageAtDistance(100, 3, 2, 1, 0.1), 93);
  });

  it("applies jammer and computer examples", () => {
    assert.ok(Math.abs(torpedoAccuracy(0.8, 0.2, 0, 0.01) - 0.64) < 1e-9);
    assert.ok(Math.abs(torpedoAccuracy(0.5, 0, 0.3, 0.01) - (0.5 + 0.5 * 0.3)) < 1e-9);
  });

  it("carries leftover armour past a kill limit", () => {
    const hit = applyArmorDamage({ armor: 20, quantity: 1, quantityDamaged: 0, damage: 0 }, 1000, 1, "exact");
    assert.equal(hit.destroyed, 1);
    assert.equal(hit.quantity, 0);
    assert.ok(hit.leftover > 0);
  });
});

describe("plans", () => {
  it("converts the legacy primary and secondary form both ways", () => {
    const legacy = fromLegacy({ primary: "armed", secondary: "any", tactic: "maximizeDamage", attackWho: "enemies", dumpCargo: true });
    assert.deepEqual(legacy.targets, [{ class: "armed" }, { class: "any" }]);
    assert.deepEqual(toLegacy(legacy), {
      primary: "armed",
      secondary: "any",
      tactic: "maximizeDamage",
      attackWho: "enemies",
      dumpCargo: true,
    });
    const dropped = fromLegacy({ primary: "armed", secondary: "none", tactic: "disengage", attackWho: "nobody" });
    assert.deepEqual(dropped.targets, [{ class: "armed" }]);
  });

  it("rejects selectors after none and an exact range off the board", () => {
    const plan: BattlePlan = {
      schemaVersion: 1,
      id: "bad",
      name: "Bad",
      targets: [{ class: "none" }, { class: "any" }],
      tactic: "disengage",
      attackWho: "nobody",
      range: { stance: "exact", distance: 40 },
    };
    assert.deepEqual(validatePlan(plan, { maxTargets: 8, boardWidth: 20 }), ["selectors after none", "exact range is off the board"]);
  });
});

describe("capital ship battle speed", () => {
  it("uses the conventional engine and ignores a ram scoop", () => {
    const built = buildDesign(
      {
        id: "bb",
        owner: 0,
        name: "Battleship",
        hullId: "capital",
        slots: [
          { slotIndex: 0, componentId: "scoop", count: 3 },
          { slotIndex: 1, componentId: "qj5", count: 1 },
        ],
      },
      { prt: "JoAT", lrts: [] },
      catalog,
      defaultBattleConfig,
    );
    assert.equal(built.idealSpeed, 5);
    assert.equal(built.numEngines, 1);
  });
});

describe("battle config objects", () => {
  it("matches the committed json files", () => {
    assert.deepEqual(defaultBattleConfig, readJson(join(root, "tech-tree/scale42/battle.config.json")));
    assert.deepEqual(parityBattleConfig, readJson(join(root, "tech-tree/scale42/battle.config.parity.json")));
  });
});

const catalog: DesignCatalog = {
  parts: new Map([
    ["scout", { id: "scout", name: "Scout", kind: "hull", hullType: "Scout", mass: 8, armor: 20, initiative: 1, cost: { resources: 10, ironium: 4, boranium: 2, germanium: 4 } }],
    ["base", { id: "base", name: "Starbase", kind: "hull", hullType: "Starbase", mass: 100, armor: 500, shield: 200, initiative: 4, rangeBonus: 1, cost: { resources: 100, ironium: 50, boranium: 20, germanium: 80 } }],
    ["capital", { id: "capital", name: "Battleship", kind: "hull", hullType: "CapitalShip", mass: 200, armor: 2000, initiative: 10, cost: { resources: 200, ironium: 100, boranium: 20, germanium: 20 } }],
    ["scoop", { id: "scoop", name: "Ram Scoop", kind: "component", mass: 10, engineRole: "travel", ramScoop: true, idealSpeed: 10, cost: { resources: 8, ironium: 3, boranium: 2, germanium: 9 } }],
    ["qj5", { id: "qj5", name: "Quick Jump 5", kind: "component", mass: 4, engineRole: "travel", idealSpeed: 5, cost: { resources: 5, ironium: 0, boranium: 0, germanium: 3 } }],
    ["qj6", { id: "qj6", name: "Quick Jump 6", kind: "component", mass: 4, engineRole: "travel", idealSpeed: 6, cost: { resources: 6, ironium: 0, boranium: 0, germanium: 4 } }],
    ["beam", { id: "beam", name: "Beam", kind: "component", mass: 1, isWeapon: true, power: 10, range: 6, weaponInitiative: 4, cost: { resources: 8, ironium: 0, boranium: 2, germanium: 2 } }],
    ["short", { id: "short", name: "Short", kind: "component", mass: 1, isWeapon: true, power: 20, range: 3, weaponInitiative: 5, cost: { resources: 8, ironium: 0, boranium: 2, germanium: 2 } }],
    ["torp", { id: "torp", name: "Torpedo", kind: "component", mass: 2, isWeapon: true, power: 25, range: 5, accuracy: 0.8, weaponInitiative: 2, cost: { resources: 12, ironium: 8, boranium: 0, germanium: 4 } }],
  ]),
};

function setup(partial: {
  engine?: string;
  weapon?: string;
  range?: number;
  quantity?: number;
  tactic?: BattlePlan["tactic"];
  stance?: BattlePlan["range"];
  targets?: BattlePlan["targets"];
  attackWho?: BattlePlan["attackWho"];
  starbase?: boolean;
  seed?: number;
  dump?: boolean;
  fireMode?: BattlePlan["fireMode"];
  retreat?: BattlePlan["retreat"];
  extraTokens?: BattleSetup["fleets"][number]["tokens"];
}): BattleSetup {
  const engine = partial.engine ?? "qj6";
  const weapon = partial.weapon ?? "beam";
  const plan = (id: string, owner: number): BattlePlan => ({
    schemaVersion: 1,
    id,
    name: id,
    targets: partial.targets ?? [{ class: "armed" }, { class: "any" }],
    tactic: partial.tactic ?? "maximizeDamage",
    attackWho: partial.attackWho ?? "enemies",
    ...(partial.dump ? { dumpCargo: true } : {}),
    ...(partial.fireMode ? { fireMode: partial.fireMode } : {}),
    ...(partial.stance ? { range: partial.stance } : {}),
    ...(partial.retreat ? { retreat: partial.retreat } : {}),
  });
  const design = (id: string, owner: number, hull: string, slots: { slotIndex: number; componentId: string; count: number }[]) => ({
    id,
    owner,
    name: id,
    hullId: hull,
    slots,
  });
  const fleets: BattleSetup["fleets"] = [
    {
      id: "f1",
      owner: 1,
      fleetNum: 1,
      planId: "p1",
      cargo: { ironium: 0, boranium: 0, germanium: 0, colonists: 0 },
      tokens: [{ designId: "d1", quantity: partial.quantity ?? 1, quantityDamaged: 0, damagePerShip: 0 }, ...(partial.extraTokens ?? [])],
    },
    {
      id: "f2",
      owner: 2,
      fleetNum: 1,
      planId: "p2",
      cargo: { ironium: 0, boranium: 0, germanium: 0, colonists: 0 },
      tokens: [{ designId: "d2", quantity: partial.quantity ?? 1, quantityDamaged: 0, damagePerShip: 0 }],
    },
  ];
  return {
    schemaVersion: 1,
    seed: partial.seed ?? 1,
    location: { kind: "deepSpace" },
    players: [
      { num: 1, name: "One", race: { prt: "HE", lrts: [] } },
      { num: 2, name: "Two", race: { prt: "HE", lrts: [] } },
    ],
    designs: [
      design("d1", 1, "scout", [
        { slotIndex: 1, componentId: engine, count: 1 },
        { slotIndex: 2, componentId: weapon, count: 1 },
      ]),
      design("d2", 2, "scout", [
        { slotIndex: 1, componentId: engine, count: 1 },
        { slotIndex: 2, componentId: weapon, count: 1 },
      ]),
      design("sb", 2, "base", [{ slotIndex: 1, componentId: weapon, count: 1 }]),
    ],
    fleets,
    plans: [
      { owner: 1, plan: plan("p1", 1) },
      { owner: 2, plan: plan("p2", 2) },
      { owner: 2, plan: { ...plan("starbase", 2), id: "starbase", name: "Starbase", targets: [{ class: "armed" }, { class: "any" }] } },
    ],
    ...(partial.starbase ? { starbase: { owner: 2, designId: "sb", planId: "starbase" } } : {}),
  };
}

function firstFire(record: ReturnType<typeof runBattle>): number | undefined {
  return record.rounds.log.find((round) => round.events.some((event) => event.type === "beam" || event.type === "torpedo"))?.round;
}

describe("runBattle", () => {
  it("opens fire on the contact table for speed 1", () => {
    assert.equal(firstFire(runBattle(setup({ weapon: "beam" }), undefined, catalog)), 5);
    const short = catalog.parts.get("short");
    assert.ok(short);
    const range3 = runBattle(setup({ weapon: "short" }), undefined, catalog);
    assert.equal(firstFire(range3), 6);
  });

  it("opens fire on the contact table for speed 0.75", () => {
    assert.equal(firstFire(runBattle(setup({ engine: "qj5", weapon: "beam" }), undefined, catalog)), 6);
    assert.equal(firstFire(runBattle(setup({ engine: "qj5", weapon: "short" }), undefined, catalog)), 8);
  });

  it("is deterministic when the input arrays are reordered", () => {
    const first = runBattle(setup({}), undefined, catalog);
    const shuffled = setup({});
    shuffled.players.reverse();
    shuffled.fleets.reverse();
    shuffled.designs.reverse();
    shuffled.plans.reverse();
    const second = runBattle(shuffled, undefined, catalog);
    const third = runBattle(setup({}), undefined, catalog);
    assert.deepEqual(second, first);
    assert.deepEqual(third, first);
  });

  it("does not start when only a starbase is armed", () => {
    const battle = setup({ starbase: true });
    battle.fleets = battle.fleets.filter((fleet) => fleet.owner === 2).map((fleet) => ({
      ...fleet,
      tokens: fleet.tokens.map((token) => ({ ...token, designId: "d2" })),
    }));
    const quiet = runBattle(
      {
        ...battle,
        designs: battle.designs.map((design) => (design.id === "d2" ? { ...design, slots: [] } : design)),
        fleets: [
          { ...battle.fleets[0]!, tokens: [] },
        ].filter((fleet) => fleet.tokens.length > 0),
      },
      undefined,
      catalog,
    );
    assert.equal(quiet.result.endReason, "noHostility");
  });

  it("keeps armed tokens ahead of unarmed ones when the cap is tight", () => {
    const battle = setup({});
    battle.designs.push({
      id: "box",
      owner: 1,
      name: "Box",
      hullId: "scout",
      slots: [{ slotIndex: 1, componentId: "qj6", count: 1 }],
    });
    const fleet = battle.fleets[0];
    assert.ok(fleet);
    fleet.tokens = [
      { designId: "box", quantity: 3, quantityDamaged: 0, damagePerShip: 0 },
      { designId: "d1", quantity: 1, quantityDamaged: 0, damagePerShip: 0 },
    ];
    const record = runBattle(battle, { tokens: { max: 2 } }, catalog);
    assert.deepEqual(record.tokens.filter((token) => token.player === 1).map((token) => token.designId), ["d1"]);
    assert.equal(record.excluded?.some((token) => token.designId === "box"), true);
  });

  it("adopts the highest-cost same-owner fleet plan for the starbase", () => {
    const battle = setup({ starbase: true });
    const fleetPlan = battle.plans.find((entry) => entry.plan.id === "p2");
    const starbasePlan = battle.plans.find((entry) => entry.plan.id === "starbase");
    assert.ok(fleetPlan && starbasePlan);
    fleetPlan.plan = { ...fleetPlan.plan, tactic: "maximizeDamage" };
    starbasePlan.plan = { ...starbasePlan.plan, tactic: "disengage" };
    const record = runBattle(battle, undefined, catalog);
    assert.equal(record.starbase?.adoptedFromFleetId, "f2");
    assert.equal(record.tokens.find((token) => token.isStarbase)?.plan.tactic, "maximizeDamage");
    assert.equal(record.tokens.find((token) => token.isStarbase)?.movementQb, 0);
  });

  it("holds a max-range ship out at its weapon range", () => {
    const record = runBattle(setup({ stance: { stance: "maxRange" }, tactic: "maximizeDamageRatio" }), undefined, catalog);
    const left = where(record, 1, 12);
    const right = where(record, 2, 12);
    const gap = Math.max(Math.abs(left[0] - right[0]), Math.abs(left[1] - right[1]));
    assert.ok(gap >= 5, `gap ${gap}`);
  });

  it("matches the speed-1 golden summary", () => {
    const record = runBattle(setup({}), undefined, catalog);
    const summary = {
      endReason: record.result.endReason,
      roundsFought: record.result.roundsFought,
      firstFire: firstFire(record) ?? null,
      movementQb: record.tokens.map((token) => token.movementQb),
      anchors: record.players.filter((player) => player.participant).map((player) => player.anchor),
    };
    const dir = join(dirname(fileURLToPath(import.meta.url)), "golden");
    const path = join(dir, "speed-1.json");
    if (process.env.UPDATE_GOLDEN === "1") {
      mkdirSync(dir, { recursive: true });
      writeFileSync(path, `${JSON.stringify(summary, null, 2)}\n`);
    }
    assert.deepEqual(summary, JSON.parse(readFileSync(path, "utf8")));
  });
});

function where(record: ReturnType<typeof runBattle>, id: number, round: number): [number, number] {
  const token = record.tokens.find((item) => item.id === id);
  assert.ok(token);
  let point: [number, number] = [token.start[0], token.start[1]];
  for (const entry of record.rounds.log) {
    if (entry.round > round) break;
    for (const event of entry.events) {
      if (event.type === "move" && event.token === id) point = [event.to[0], event.to[1]];
    }
  }
  return point;
}
