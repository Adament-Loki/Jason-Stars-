import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { describe, it } from "node:test";
import { createUniverseServer } from "../src/server.js";

describe("battle api", () => {
  it("serves the demo battle and hides the lab when the flag is off", async () => {
    await withServer(false, async (base) => {
      const meta = await json(await fetch(`${base}/api/battle/meta`));
      assert.equal(meta.battleLab, false);
      const list = await json(await fetch(`${base}/api/battles`));
      assert.equal(list.battles[0].id, "demo");
      const detail = await json(await fetch(`${base}/api/battles/demo`));
      assert.equal(detail.record.seed, 7);
      assert.equal(detail.record.configHash.startsWith("sha1:"), true);
      assert.equal((await fetch(`${base}/api/battles/simulate`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status, 404);
      const plans = await json(await fetch(`${base}/api/battle-plans/1`));
      assert.equal(plans.plans.some((plan: { id: string }) => plan.id === "default"), true);
      const saved = await fetch(`${base}/api/battle-plans/1/default`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...plans.plans.find((plan: { id: string }) => plan.id === "default"), tactic: "disengage" }),
      });
      assert.equal(saved.status, 200);
      const removed = await fetch(`${base}/api/battle-plans/1/default`, { method: "DELETE" });
      assert.equal(removed.status, 400);
    });
  });

  it("runs a simulation when the lab flag is on", async () => {
    await withServer(true, async (base) => {
      const demo = await json(await fetch(`${base}/api/battles/demo`));
      const setup = {
        schemaVersion: 1,
        seed: 3,
        location: { kind: "deepSpace" },
        players: demo.record.players.map((player: { num: number; name: string }) => ({
          num: player.num,
          name: player.name,
          race: { prt: "HE", lrts: [] },
        })),
        designs: [
          { id: "d1", owner: 1, name: "Blue Scout", hullId: "scout", slots: [{ slotIndex: 1, componentId: "quick-jump-5", count: 1 }, { slotIndex: 2, componentId: "disruptor", count: 1 }] },
          { id: "d2", owner: 2, name: "Red Scout", hullId: "scout", slots: [{ slotIndex: 1, componentId: "quick-jump-5", count: 1 }, { slotIndex: 2, componentId: "disruptor", count: 1 }] },
        ],
        fleets: [
          { id: "f1", owner: 1, fleetNum: 1, planId: "default", cargo: { ironium: 0, boranium: 0, germanium: 0, colonists: 0 }, tokens: [{ designId: "d1", quantity: 2, quantityDamaged: 0, damagePerShip: 0 }] },
          { id: "f2", owner: 2, fleetNum: 1, planId: "default", cargo: { ironium: 0, boranium: 0, germanium: 0, colonists: 0 }, tokens: [{ designId: "d2", quantity: 2, quantityDamaged: 0, damagePerShip: 0 }] },
        ],
        plans: [
          { owner: 1, plan: { schemaVersion: 1, id: "default", name: "Default", targets: [{ class: "any" }], tactic: "maximizeDamage", attackWho: "enemies" } },
          { owner: 2, plan: { schemaVersion: 1, id: "default", name: "Default", targets: [{ class: "any" }], tactic: "maximizeDamage", attackWho: "enemies" } },
        ],
      };
      const simulated = await json(await fetch(`${base}/api/battles/simulate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(setup),
      }));
      assert.equal(simulated.record.seed, 3);
      const many = await json(await fetch(`${base}/api/battles/simulate-many`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ setup, seeds: [1, 2, 3] }),
      }));
      assert.equal(many.battles.length, 3);
    });
  });
});

async function withServer(battleLab: boolean, run: (base: string) => Promise<void>): Promise<void> {
  const { server } = createUniverseServer({ battleLab });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    server.closeAllConnections();
    server.close();
    await once(server, "close");
  }
}

async function json(response: Response): Promise<Record<string, any>> {
  return (await response.json()) as Record<string, any>;
}
