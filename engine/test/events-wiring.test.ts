import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { EVENT_HOOKS } from "../src/events/hooks.js";

describe("event wiring", () => {
  it("wires every step-20 hook, asteroid hits, and hazard detection", () => {
    const waiting = EVENT_HOOKS.filter((hook) => !hook.wired);
    assert.deepEqual(waiting.map((hook) => hook.id), ["ionicCloakScan"]);
    const randomEvents = readFileSync(new URL("../src/game/steps/random-events.ts", import.meta.url), "utf8");
    for (const hook of EVENT_HOOKS) {
      if (!hook.wired) continue;
      if (hook.step === "20") {
        assert.equal(randomEvents.includes(hook.id) || randomEvents.includes(alias(hook.id)), true, `${hook.id} is wired but step 20 does not call it`);
        continue;
      }
      const stepFile = new URL(`../src/game/steps/${hook.id}.ts`, import.meta.url);
      assert.equal(existsSync(stepFile), true, `${hook.id} is wired without a step module`);
      const source = readFileSync(stepFile, "utf8");
      assert.equal(source.includes(hook.id), true, `${hook.id} is wired but the step does not import it`);
    }
  });
});

function alias(id: string): string {
  if (id === "dropExpiredHazards") return "dropExpired";
  if (id === "collapseWormholes") return "collapseWormholes";
  if (id === "spawnWormholes") return "spawnWormholes";
  if (id === "asteroidCollision") return "collisionDue";
  if (id === "cometStrike") return "cometDue";
  if (id === "planetaryChange") return "planetaryChangeDue";
  if (id === "mineralDiscovery") return "discoverMineral";
  return id;
}
