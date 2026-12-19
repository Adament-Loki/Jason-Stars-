import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  designSignature,
  dropOntoSlot,
  firstOpenSlot,
  moveStack,
  pushHistory,
  clickMode,
  placementAmount,
  quantityMode,
  redoHistory,
  removeFromSlot,
  resetHistory,
  slotAcceptsType,
  spatialNeighbor,
  undoHistory,
  type History,
} from "../src/designer/edits.ts";
import type { ShipDesign } from "@jason-stars/contracts";

const hull = [
  { type: "Engine", count: 1 },
  { type: "Weapon", count: 6 },
  { type: "General", count: 2 },
];

function design(slots: ShipDesign["slots"]): ShipDesign {
  return {
    id: "d",
    empireId: "demo",
    kind: "ship",
    name: "Scout",
    notes: "",
    hullId: "scout",
    imageIndex: 0,
    slots,
    version: 1,
    createdTurn: 0,
    libraryVersion: "",
    ownerKind: "own",
    obsolete: false,
  };
}

describe("designer edits", () => {
  it("reads modifiers at drop time", () => {
    assert.equal(quantityMode(false, false), "one");
    assert.equal(quantityMode(true, false), "four");
    assert.equal(quantityMode(false, true), "fill");
    assert.equal(quantityMode(true, true), "fill");
  });

  it("adds, replaces, and clamps", () => {
    assert.equal(slotAcceptsType("Weapon", "Beam"), true);
    assert.equal(slotAcceptsType("Weapon", "Engine"), false);
    const added = dropOntoSlot([], 1, "laser", 6, true, false, "Weapon");
    assert.deepEqual(added, [{ slotIndex: 1, partId: "laser", quantity: 4 }]);
    const more = dropOntoSlot(added, 1, "laser", 6, true, false, "Weapon");
    assert.equal(more[0]?.quantity, 6);
    const replaced = dropOntoSlot(more, 1, "phaser", 3, false, false, "Weapon");
    assert.deepEqual(replaced, [{ slotIndex: 1, partId: "phaser", quantity: 1 }]);
  });

  it("places by the shared amount", () => {
    assert.equal(placementAmount({ slotType: "Engine", capacity: 3, current: 0, samePart: false, shift: false, ctrl: false }), 3);
    assert.equal(placementAmount({ slotType: "ManeuverEngine", capacity: 1, current: 0, samePart: false, shift: true, ctrl: false }), 1);
    assert.equal(placementAmount({ slotType: "Engine", capacity: 2, current: 0, samePart: false, shift: false, ctrl: true }), 2);
    assert.equal(placementAmount({ slotType: "Weapon", capacity: 6, current: 0, samePart: false, shift: false, ctrl: false }), 1);
    assert.equal(placementAmount({ slotType: "Weapon", capacity: 6, current: 1, samePart: true, shift: true, ctrl: false }), 5);
    assert.equal(placementAmount({ slotType: "Weapon", capacity: 6, current: 5, samePart: true, shift: true, ctrl: false }), 6);
    assert.equal(placementAmount({ slotType: "Weapon", capacity: 6, current: 2, samePart: true, shift: false, ctrl: true }), 6);
    assert.equal(placementAmount({ slotType: "Weapon", capacity: 6, current: 4, samePart: false, shift: false, ctrl: false }), 1);
  });

  it("removes one, four, or the stack and swaps slots", () => {
    const slots = [{ slotIndex: 1, partId: "laser", quantity: 6 }];
    assert.equal(removeFromSlot(slots, 1, "one")[0]?.quantity, 5);
    assert.equal(removeFromSlot(slots, 1, "four")[0]?.quantity, 2);
    assert.equal(removeFromSlot(slots, 1, "fill").length, 0);
    const swapped = moveStack(
      [
        { slotIndex: 0, partId: "drive", quantity: 1 },
        { slotIndex: 1, partId: "laser", quantity: 4 },
      ],
      0,
      1,
      1,
      6,
    );
    assert.deepEqual(swapped, [
      { slotIndex: 0, partId: "laser", quantity: 1 },
      { slotIndex: 1, partId: "drive", quantity: 1 },
    ]);
  });

  it("finds the first slot with room", () => {
    const slots = [{ slotIndex: 1, partId: "laser", quantity: 6 }];
    assert.equal(firstOpenSlot(hull, slots, "Beam", "laser"), 2);
    assert.equal(firstOpenSlot(hull, [], "Engine", "drive"), 0);
  });

  it("keeps 100 undo steps and one coalesced rename", () => {
    let history: History<ShipDesign> = resetHistory(design([]));
    for (let step = 0; step < 105; step += 1) {
      history = pushHistory(history, design([{ slotIndex: 1, partId: "laser", quantity: step + 1 }]), (left, right) => designSignature(left) === designSignature(right), false);
    }
    assert.equal(history.past.length, 100);
    history = undoHistory(history);
    assert.equal(history.present.slots[0]?.quantity, 104);
    history = redoHistory(history);
    assert.equal(history.present.slots[0]?.quantity, 105);

    let named = resetHistory(design([]));
    named = pushHistory(named, { ...named.present, name: "S" }, (left, right) => designSignature(left) === designSignature(right), false);
    named = pushHistory(named, { ...named.present, name: "Sc" }, (left, right) => designSignature(left) === designSignature(right), true);
    assert.equal(named.past.length, 1);
    assert.equal(undoHistory(named).present.name, "Scout");
  });

  it("fills engine slots on click and uses the modifier on other slots", () => {
    assert.equal(clickMode("Engine", false, false), "fill");
    assert.equal(clickMode("ManeuverEngine", true, false), "fill");
    assert.equal(clickMode("Weapon", false, false), "one");
    assert.equal(clickMode("Weapon", true, false), "four");
    assert.equal(clickMode("Weapon", false, true), "fill");
    assert.equal(clickMode("General", true, true), "fill");
  });

  it("moves to the nearest slot in that direction", () => {
    const points = [
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 0, y: 2 },
    ];
    assert.equal(spatialNeighbor(points, 0, "right"), 1);
    assert.equal(spatialNeighbor(points, 0, "down"), 2);
    assert.equal(spatialNeighbor(points, 1, "left"), 0);
    assert.equal(spatialNeighbor(points, 0, "up"), 0);
  });
});
