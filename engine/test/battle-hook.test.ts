import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getBattleSimulator, registerBattleSimulator } from "../src/design/battle-hook.js";

describe("battle hook", () => {
  it("stays unregistered until a battle screen installs a simulator", () => {
    registerBattleSimulator(null);
    assert.equal(getBattleSimulator(), null);
  });
});
