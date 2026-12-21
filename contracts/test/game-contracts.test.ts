import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { Ajv2020 } from "ajv/dist/2020.js";
import { ORDER_OPS } from "../src/game/orders.js";

const schemaDir = new URL("../schema/", import.meta.url);
const exampleDir = new URL("../examples/game/", import.meta.url);

const ajv = new Ajv2020({ allErrors: true, strict: false });
for (const name of [
  "battle-plan.schema.json",
  "game/defs.schema.json",
  "game/order-op.schema.json",
  "game/game-state.schema.json",
  "game/turn-orders.schema.json",
  "game/player-view.schema.json",
  "game/game-event.schema.json",
  "game/validation-message.schema.json",
]) {
  ajv.addSchema(JSON.parse(readFileSync(new URL(name, schemaDir), "utf8")));
}

const documents = [
  { name: "gameState", schema: "game-state.schema.json", file: "game-state.json", breakA: (doc: Record<string, unknown>) => { doc.schema = "nope"; }, breakB: (doc: Record<string, unknown>) => { doc.extra = true; } },
  { name: "turnOrders", schema: "game-turn-orders.schema.json", file: "turn-orders.json", breakA: (doc: Record<string, unknown>) => { doc.submitted = "yes"; }, breakB: (doc: Record<string, unknown>) => { delete doc.gameId; } },
  { name: "playerView", schema: "game-player-view.schema.json", file: "player-view.json", breakA: (doc: Record<string, unknown>) => { doc.schemaVersion = 2; }, breakB: (doc: Record<string, unknown>) => { doc.hidden = true; } },
  { name: "gameEvent", schema: "game-event.schema.json", file: "game-event.json", breakA: (doc: Record<string, unknown>) => { doc.audience = "everyone"; }, breakB: (doc: Record<string, unknown>) => { delete doc.payload; } },
  { name: "validationMessage", schema: "game-validation-message.schema.json", file: "validation-message.json", breakA: (doc: Record<string, unknown>) => { doc.severity = "fatal"; }, breakB: (doc: Record<string, unknown>) => { doc.note = "x"; } },
] as const;

describe("game contract documents", () => {
  for (const document of documents) {
    it(`accepts one valid ${document.name} and rejects two invalid ones`, () => {
      const validate = ajv.getSchema(document.schema);
      assert.ok(validate);
      const valid = load(document.file);
      assert.equal(validate(valid), true, ajv.errorsText(validate.errors));
      const first = structuredClone(valid);
      document.breakA(first);
      assert.equal(validate(first), false);
      const second = structuredClone(valid);
      document.breakB(second);
      assert.equal(validate(second), false);
    });
  }
});

describe("order ops", () => {
  const validate = ajv.getSchema("game-order-op.schema.json");
  assert.ok(validate);
  for (const op of ORDER_OPS) {
    it(`accepts one valid ${op} and rejects one invalid ${op}`, () => {
      assert.equal(validate(validOp(op)), true, ajv.errorsText(validate.errors));
      assert.equal(validate({ op, unexpected: true }), false);
    });
  }
});

function load(name: string): Record<string, unknown> {
  return JSON.parse(readFileSync(new URL(name, exampleDir), "utf8")) as Record<string, unknown>;
}

function validOp(op: (typeof ORDER_OPS)[number]): Record<string, unknown> {
  const allocation = { energy: 10, weapons: 10, propulsion: 10, construction: 10, electronics: 15, biotechnology: 15, miniaturization: 15, planetary: 15 };
  const design = {
    id: "d1", empireId: "p1", kind: "ship", name: "Scout", notes: "", hullId: "scout", imageIndex: 0,
    slots: [{ slotIndex: 0, partId: "quick-jump-5", quantity: 1 }], version: 1, createdTurn: 0, libraryVersion: "scale42", ownerKind: "own", obsolete: false,
  };
  const plan = { schemaVersion: 1, id: "default", name: "Default", targets: [{ class: "any" }], tactic: "maximizeDamageRatio", attackWho: "enemies" };
  switch (op) {
    case "setResearch": return { op, budgetPct: 20, allocation };
    case "setQueue": return { op, planetId: "planet-1", items: [{ kind: "mines", quantity: 2 }] };
    case "applyQueueTemplate": return { op, planetIds: ["planet-1"], templateId: "t1" };
    case "setLeftoverToResearch": return { op, planetId: "planet-1", value: true };
    case "setPacketTarget": return { op, planetId: "planet-1", targetPlanetId: "planet-2", warp: 6 };
    case "setRouteTarget": return { op, planetId: "planet-1", targetPlanetId: null };
    case "saveQueueTemplate": return { op, template: { id: "t1", name: "Mines", items: [{ kind: "mines", quantity: 2 }] } };
    case "deleteQueueTemplate": return { op, id: "t1" };
    case "setWaypoints": return { op, fleetId: "f1", waypoints: [{ target: { kind: "mysteryTrader" }, warp: 6, task: { kind: "none" } }] };
    case "setFleetName": return { op, fleetId: "f1", name: "Scout" };
    case "setFleetBattlePlan": return { op, fleetId: "f1", planId: "default" };
    case "setRepeatOrders": return { op, fleetId: "f1", value: false };
    case "splitFleet": return { op, fleetId: "f1", tokens: [{ designId: "d1", quantity: 1 }], newFleetTempId: "tmp:1" };
    case "splitAll": return { op, fleetId: "f1", tempIdPrefix: "tmp:" };
    case "mergeFleets": return { op, targetFleetId: "f1", fleetIds: ["f2"] };
    case "transferCargo": return { op, fleetId: "f1", to: { planet: "planet-1" }, delta: { i: 1, b: 0, g: 0, colonists: 0, fuel: 0 } };
    case "createDesign": return { op, tempId: "tmp:d", design };
    case "updateDesign": return { op, designId: "d1", design, version: 1 };
    case "copyDesign": return { op, designId: "d1", tempId: "tmp:d2", name: "Scout B" };
    case "deleteDesign": return { op, designId: "d1", confirmDestroy: true };
    case "setDesignObsolete": return { op, designId: "d1", value: true };
    case "createBattlePlan": return { op, plan };
    case "updateBattlePlan": return { op, plan };
    case "deleteBattlePlan": return { op, planId: "default" };
    case "setRelation": return { op, playerNum: 2, relation: "friend" };
    case "sendMessage": return { op, toPlayer: "all", text: "Hello" };
    case "setMinefieldDetonate": return { op, minefieldId: "m1", value: true };
    case "resign": return { op, confirm: true };
  }
}
