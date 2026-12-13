import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { EVENT_HOOKS } from "../src/events/hooks.js";

describe("event wiring", () => {
  it("lists hooks that are still waiting, and rejects a wired hook the step does not import", () => {
    const waiting = EVENT_HOOKS.filter((hook) => !hook.wired);
    console.log(waiting.map((hook) => `step ${hook.step} ${hook.id} unwired`).join("\n"));
    for (const hook of EVENT_HOOKS) {
      if (!hook.wired) continue;
      const stepFile = new URL(`../src/game/steps/${hook.id}.ts`, import.meta.url);
      assert.equal(existsSync(stepFile), true, `${hook.id} is wired without a step module`);
      const source = readFileSync(stepFile, "utf8");
      assert.equal(source.includes(hook.id), true, `${hook.id} is wired but the step does not import it`);
    }
  });
});
