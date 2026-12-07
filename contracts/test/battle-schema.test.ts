import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { Ajv2020 } from "ajv/dist/2020.js";
import type { ErrorObject, ValidateFunction } from "ajv";
import type { BattlePlan, BattleRecord, BattleSetup } from "../src/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const schemaDir = join(here, "../schema");
const repoRoot = join(here, "../..");

const defaultPlan: BattlePlan = {
  schemaVersion: 1,
  id: "default",
  name: "Default",
  isDefault: true,
  builtIn: true,
  targets: [{ class: "armed" }, { class: "any" }],
  tactic: "maximizeDamageRatio",
  attackWho: "enemies",
  dumpCargo: false,
};

const missileWall: BattlePlan = {
  schemaVersion: 1,
  id: "missile-wall",
  name: "Missile Wall",
  targets: [
    { class: "armed", has: ["noShields"], sizeRank: { min: 4 } },
    { class: "armed" },
    { class: "any" },
  ],
  tactic: "maximizeDamageRatio",
  attackWho: "enemies",
  fireMode: "finishWounded",
  range: { stance: "maxRange" },
  retreat: {
    mode: "any",
    scope: "fleet",
    when: [{ armorLostPct: 60 }, { outnumbered: { ratio: 3 } }],
  },
  tokenOverrides: [
    {
      match: { has: ["beam"] },
      role: "screen",
      patch: {
        range: { stance: "pointBlank" },
        tactic: "maximizeDamage",
        fireMode: "spread",
      },
    },
  ],
};

const bodyguard: BattlePlan = {
  schemaVersion: 1,
  id: "bodyguard",
  name: "Bodyguard",
  targets: [{ class: "armed" }, { class: "any" }],
  tactic: "maximizeDamage",
  attackWho: { players: [2, 3] },
  escort: { protect: { hullId: ["battleship"] }, radius: 2, intercept: true },
  slotRules: [{ weaponKind: "sapper", targets: [{ has: ["shields"] }] }],
  rules: [
    {
      if: {
        and: [{ enemyHas: { has: ["torpedo"] } }, { not: { enemyFasterThanUs: true } }],
      },
      then: { range: { stance: "pointBlank" }, tactic: "maximizeDamage" },
    },
  ],
};

const setup: BattleSetup = {
  schemaVersion: 1,
  seed: 123456789,
  location: { kind: "planet", planetId: "p-17", name: "Altair" },
  players: [
    {
      num: 1,
      name: "Jason",
      race: { prt: "WM", lrts: ["RegeneratingShields"] },
      color: "#8eb6ff",
    },
    { num: 2, name: "AI-2", race: { prt: "IL", lrts: [] } },
  ],
  relations: [{ a: 1, b: 2, status: "enemy" }],
  designs: [
    {
      id: "d1-bb",
      owner: 1,
      name: "Hammer BB",
      hullId: "battleship",
      slots: [{ slotIndex: 0, componentId: "trans-star-10", count: 3 }],
    },
  ],
  fleets: [
    {
      id: "f1",
      owner: 1,
      fleetNum: 1,
      planId: "default",
      cargo: { ironium: 0, boranium: 0, germanium: 0, colonists: 0 },
      tokens: [{ designId: "d1-bb", quantity: 4, quantityDamaged: 0, damagePerShip: 0 }],
    },
  ],
  starbase: { owner: 2, designId: "d2-station" },
  plans: [{ owner: 1, plan: defaultPlan }],
  options: { recordDecisions: false },
};

const record: BattleRecord = {
  schemaVersion: 1,
  engineVersion: "battle-1.0.0",
  configHash: "set by backend",
  seed: 123456789,
  board: { width: 20, height: 20 },
  scale: { range: 1, movement: 1 },
  rounds: {
    max: 22,
    log: [
      {
        round: 1,
        events: [
          { seq: 1, type: "move", token: 1, from: [2, 8], to: [3, 8] },
          {
            seq: 9,
            type: "beam",
            token: 1,
            slot: 4,
            target: 7,
            from: [5, 9],
            to: [8, 10],
            distance: 3,
            shieldDmg: 410,
            armorDmg: 120,
            killed: 0,
            targetAfter: { quantity: 6, quantityDamaged: 6, damagePct: 4.1, shieldPool: 0 },
          },
          {
            seq: 12,
            type: "torpedo",
            token: 3,
            slot: 2,
            target: 7,
            fired: 24,
            hits: 17,
            misses: 7,
            shieldDmg: 300,
            armorDmg: 2210,
            killed: 2,
            targetAfter: { quantity: 4, quantityDamaged: 4, damagePct: 31, shieldPool: 0 },
          },
          { seq: 15, type: "destroyed", token: 7 },
          {
            seq: 16,
            type: "tacticChange",
            token: 5,
            from: "disengageIfChallenged",
            to: "disengage",
            reason: "armorDamaged",
          },
          { seq: 20, type: "retreated", token: 9 },
          { seq: 21, type: "shieldRegen", token: 2, amount: 80 },
          {
            seq: 22,
            type: "decision",
            token: 1,
            chosenTarget: 7,
            selectorIndex: 0,
            reason: "attractiveness",
          },
          { seq: 23, type: "planChange", token: 5, reason: "retreat:armorLostPct" },
        ],
      },
    ],
  },
  players: [{ num: 1, name: "Jason", anchor: [2, 8], participant: true }],
  hostility: { "1": [2], "2": [1] },
  tokens: [
    {
      id: 1,
      player: 1,
      fleetId: "f1",
      designId: "d1-bb",
      designName: "Hammer BB",
      hullId: "battleship",
      start: [2, 8],
      quantity: 4,
      quantityDamaged: 0,
      damagePerShip: 0,
      armorPerShip: 2900,
      shieldPool: 1600,
      initiative: 13,
      movementQb: 6,
      mass: 560,
      isStarbase: false,
      weapons: [{ slot: 4, componentId: "disruptor", count: 6, rangeB: 4, initiative: 21 }],
      plan: {
        tactic: "maximizeDamageRatio",
        targets: [{ class: "armed" }, { class: "any" }],
        attackWho: "enemies",
      },
    },
  ],
  result: {
    endReason: "roundLimit",
    roundsFought: 6,
    byPlayer: {
      "1": {
        shipsStart: 10,
        shipsLost: 2,
        shipsRetreated: 0,
        damageDealt: 8400,
        damageTaken: 3100,
        resourcesLost: 450,
        mineralsLost: { ironium: 240, boranium: 50, germanium: 40 },
      },
    },
    survivors: [{ token: 1, quantity: 4, quantityDamaged: 2, damagePerShip: 310 }],
    salvage: { ironium: 120, boranium: 30, germanium: 25, depositedOnPlanet: true },
    cargoLost: { "1": { ironium: 0, boranium: 0, germanium: 0, colonists: 0 } },
    techGainCandidates: [{ player: 2, fromDesigns: ["d1-bb"] }],
  },
};

describe("battle schemas", () => {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  const planSchema = readJson(join(schemaDir, "battle-plan.schema.json"));
  ajv.addSchema(planSchema);
  const plan = ajv.compile(planSchema);
  const setupSchema = ajv.compile(readJson(join(schemaDir, "battle-setup.schema.json")));
  const recordSchema = ajv.compile(readJson(join(schemaDir, "battle-record.schema.json")));
  const configSchema = ajv.compile(readJson(join(schemaDir, "battle-config.schema.json")));

  it("compiles the plan schema in Ajv strict mode", () => {
    assert.equal(typeof plan, "function");
  });

  it("matches the spec copy of the plan schema", () => {
    const specCopy = readJson(join(repoRoot, "docs/specs/battle-plan.schema.json"));
    assert.deepEqual(planSchema, specCopy);
    assert.equal(planSchema.properties.holdFire.properties.untilRound.maximum, 32);
    assert.equal(
      planSchema.$defs.retreatCondition.properties.round.properties.gte.maximum,
      32,
    );
  });

  it("accepts the spec plan examples", () => {
    assertValid(plan, defaultPlan);
    assertValid(plan, missileWall);
    assertValid(plan, bodyguard);
  });

  it("accepts a hold-fire round inside a 22-round battle", () => {
    assertValid(plan, {
      ...defaultPlan,
      id: "ambush",
      name: "Ambush",
      isDefault: false,
      holdFire: { untilRound: 22 },
      retreat: { when: [{ round: { gte: 22 } }] },
    });
  });

  it("rejects plans that break the schema", () => {
    assertInvalid(plan, { ...defaultPlan, extra: true });
    assertInvalid(plan, { ...defaultPlan, tactic: undefined });
    const { tactic: _tactic, ...missingTactic } = defaultPlan;
    assertInvalid(plan, missingTactic);
    assertInvalid(plan, { ...defaultPlan, id: "Default" });
    assertInvalid(plan, { ...defaultPlan, name: "x".repeat(33) });
    assertInvalid(plan, { ...defaultPlan, targets: [] });
    assertInvalid(plan, {
      ...defaultPlan,
      targets: Array.from({ length: 9 }, () => ({ class: "any" })),
    });
    assertInvalid(plan, { ...defaultPlan, attackWho: { players: [] } });
    assertInvalid(plan, { ...defaultPlan, attackWho: { players: [2, 2] } });
    assertInvalid(plan, { ...defaultPlan, range: { stance: "exact" } });
    assertInvalid(plan, {
      ...defaultPlan,
      retreat: { when: [{ armorLostPct: 10, shieldsDown: true }] },
    });
    assertInvalid(plan, { ...defaultPlan, schemaVersion: 2 });
    assertInvalid(plan, { ...defaultPlan, tactic: "charge" });
    assertInvalid(plan, { ...defaultPlan, holdFire: { untilRound: 33 } });
  });

  it("accepts an exact range when distance is set", () => {
    assertValid(plan, { ...defaultPlan, range: { stance: "exact", distance: 4 } });
  });

  it("accepts the section 7 setup and record", () => {
    assertValid(setupSchema, setup);
    assertValid(recordSchema, record);
  });

  it("rejects a deep-space location labelled as a planet, and an unknown end reason", () => {
    assertInvalid(setupSchema, {
      ...setup,
      location: { kind: "planet", name: "Altair" },
    });
    assertInvalid(recordSchema, {
      ...record,
      result: { ...record.result, endReason: "draw" },
    });
  });

  it("accepts the live config and the Stars! parity preset", () => {
    const live = readJson(join(repoRoot, "tech-tree/scale42/battle.config.json"));
    const parity = readJson(join(repoRoot, "tech-tree/scale42/battle.config.parity.json"));
    assertValid(configSchema, live);
    assertValid(configSchema, parity);
    assert.equal(live.featureFlags.battleLab, false);
    assert.equal(live.board.width, 20);
    assert.equal(live.board.height, 20);
    assert.equal(live.board.startGap, 15);
    assert.deepEqual(live.scale, { range: 1, movement: 1, pointBlankRange: 0 });
    assert.equal(live.rounds.max, 22);
    assert.equal(live.viewer.roundTicks, 22);
    assert.equal(live.tokens.max, 256);
    assert.equal(live.speed.minMq, 2);
    assert.equal(live.speed.maxMq, 16);
    assert.equal(live.speed.cargoDumpPenaltyMq, 1);
    assert.equal(live.movement.disengageMovesS, 7);
    assert.equal(live.movement.massVariance, 0.15);
    assert.equal(live.exploits.armorPrecision, "exact");
    assert.equal(live.exploits.respectStarbaseRangeBonus, true);
    assert.equal(live.exploits.tokenAdmission, "armedThenCost");
    assert.equal(live.torpedo.expectedValueAbove, 0);
    assert.equal(live.plans.maxPerPlayer, 32);
    assert.equal(live.plans.maxTargets, 8);
    assert.equal(parity.board.width, 10);
    assert.equal(parity.board.height, 10);
    assert.equal(parity.board.startGap, 7);
    assert.equal(parity.rounds.max, 16);
    assert.equal(parity.viewer.roundTicks, 16);
    assert.equal(parity.speed.maxMq, 10);
    assert.equal(parity.exploits.armorPrecision, 512);
    assert.equal(parity.exploits.respectStarbaseRangeBonus, false);
    assert.equal(parity.exploits.tokenAdmission, "fleetNumber");
    assert.equal(parity.torpedo.expectedValueAbove, 200);
    assert.equal(parity.scale.range, 1);
    assert.equal(parity.scale.movement, 1);
    assert.equal(parity.scale.pointBlankRange, 0);
    assertInvalid(configSchema, { ...live, invented: 1 });
  });

  it("seeds the seven built-in templates from spec section 10.1", () => {
    const dir = join(repoRoot, "engine/src/battle/plan-templates");
    const files = readdirSync(dir).filter((name) => name.endsWith(".json")).sort();
    const plans = files.map((name) => readJson(join(dir, name)));
    for (const template of plans) assertValid(plan, template);
    const byId = new Map(plans.map((template) => [template.id, template]));
    assert.deepEqual(
      [...byId.keys()].sort(),
      ["chicken", "default", "kill-starbase", "no-unarmed", "run-away", "sniper", "starbase"],
    );
    assert.equal(byId.get("default").isDefault, true);
    assert.equal(byId.get("default").tactic, "maximizeDamageRatio");
    assert.deepEqual(byId.get("default").targets, [{ class: "armed" }, { class: "any" }]);
    assert.equal(byId.get("kill-starbase").tactic, "maximizeDamage");
    assert.equal(byId.get("kill-starbase").targets[0].class, "starbase");
    assert.deepEqual(byId.get("no-unarmed").targets, [{ class: "armed" }, { class: "none" }]);
    assert.equal(byId.get("sniper").targets[0].class, "bombersFreighters");
    assert.equal(byId.get("chicken").tactic, "disengageIfChallenged");
    assert.equal(byId.get("run-away").tactic, "disengage");
    assert.equal(byId.get("run-away").attackWho, "nobody");
    assert.equal(byId.get("starbase").tactic, "maximizeDamage");
    assert.equal(byId.get("starbase").isDefault, undefined);
    const defaults = plans.filter((template) => template.isDefault === true);
    assert.equal(defaults.length, 1);
  });
});

function readJson(path: string): any {
  return JSON.parse(readFileSync(path, "utf8"));
}

function assertValid(validate: ValidateFunction, value: unknown): void {
  assert.equal(validate(value), true, formatErrors(validate.errors));
}

function assertInvalid(validate: ValidateFunction, value: unknown): void {
  assert.equal(validate(value), false);
}

function formatErrors(errors: ErrorObject[] | null | undefined): string {
  return JSON.stringify(errors, null, 2);
}
