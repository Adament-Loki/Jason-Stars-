import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cycleId, findNamed, ownedCycleIds, planetNumber } from "../src/game/game-hotkey-nav.ts";
import { cycleIndex, hotkeyAction, isTypingTarget, type HotkeyEvent } from "../src/game/hotkeys.ts";
import type { PlayerView } from "@jason-stars/contracts";

function key(partial: Partial<HotkeyEvent> & { key: string }): HotkeyEvent {
  return { ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...partial };
}

describe("game hotkeys", () => {
  it("maps the Stars keys and ignores unrelated modifiers", () => {
    assert.equal(hotkeyAction(key({ key: "F1" })), "help");
    assert.equal(hotkeyAction(key({ key: "?" })), "help");
    assert.equal(hotkeyAction(key({ key: "F2" })), "research-tree");
    assert.equal(hotkeyAction(key({ key: "F5" })), "research");
    assert.equal(hotkeyAction(key({ key: "F9" })), "submit");
    assert.equal(hotkeyAction(key({ key: "3" })), "view-concentration");
    assert.equal(hotkeyAction(key({ key: "0" })), "toggle-names");
    assert.equal(hotkeyAction(key({ key: "0", shiftKey: true })), "toggle-ship-counts");
    assert.equal(hotkeyAction(key({ key: "f", ctrlKey: true })), "find");
    assert.equal(hotkeyAction(key({ key: "+" })), "zoom-in");
    assert.equal(hotkeyAction(key({ key: "-", code: "NumpadSubtract" })), "zoom-out");
    assert.equal(hotkeyAction(key({ key: "N", shiftKey: true })), "next-starbase");
    assert.equal(hotkeyAction(key({ key: "n" })), "next-own");
    assert.equal(hotkeyAction(key({ key: "f", altKey: true })), null);
    assert.equal(hotkeyAction(key({ key: "a" })), null);
    assert.equal(hotkeyAction(key({ key: "F3" })), "reports-cycle");
    assert.equal(hotkeyAction(key({ key: "F4" })), "designer");
    assert.equal(hotkeyAction(key({ key: ")", shiftKey: true, code: "Digit0" })), "toggle-ship-counts");
    assert.equal(hotkeyAction(key({ key: "=", code: "Equal" })), "zoom-in");
    assert.equal(hotkeyAction(key({ key: "f", ctrlKey: true, shiftKey: true })), "find");
    assert.equal(hotkeyAction(key({ key: "1", ctrlKey: true })), null);
  });

  it("treats inputs and editable fields as typing", () => {
    assert.equal(isTypingTarget({ tagName: "INPUT" }), true);
    assert.equal(isTypingTarget({ tagName: "TEXTAREA" }), true);
    assert.equal(isTypingTarget({ tagName: "SELECT" }), true);
    assert.equal(isTypingTarget({ tagName: "DIV", isContentEditable: true }), true);
    assert.equal(isTypingTarget({ tagName: "BUTTON" }), false);
    assert.equal(isTypingTarget(null), false);
  });

  it("cycles a list from either end", () => {
    assert.equal(cycleIndex(3, -1, 1), 0);
    assert.equal(cycleIndex(3, -1, -1), 2);
    assert.equal(cycleIndex(3, 2, 1), 0);
    assert.equal(cycleIndex(0, 0, 1), -1);
  });

  it("finds a known planet or owned fleet and cycles owned ids", () => {
    const view = {
      planets: [
        { id: "planet-2", name: "Beta", owned: true, intel: null, x: 1, y: 2 },
        { id: "planet-9", name: "Hidden", owned: false, intel: null, x: 3, y: 4 },
        { id: "planet-4", name: "Bumgu", owned: false, intel: { env: {} }, x: 5, y: 6 },
      ],
      fleets: [
        { id: "fleet-1", name: "Scout", owned: true, num: 1, x: 7, y: 8 },
        { id: "fleet-2", name: "Seen", owned: false, num: 2, x: 9, y: 1 },
      ],
    } as unknown as PlayerView;
    assert.equal(planetNumber("planet-460"), 460);
    assert.deepEqual(ownedCycleIds(view), ["planet-2", "fleet-1"]);
    assert.equal(cycleId(["planet-2", "fleet-1"], "planet-2", 1), "fleet-1");
    assert.equal(findNamed(view, "bum")?.id, "planet-4");
    assert.equal(findNamed(view, "scout")?.kind, "fleet");
    assert.equal(findNamed(view, "hidden"), null);
    assert.equal(findNamed(view, "seen"), null);
  });
});
