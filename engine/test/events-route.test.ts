import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Hazard, WormholePair } from "@jason-stars/contracts";
import { estimateHazardRisk, hazardEffectsAt, wormholeShortcut } from "../src/events/route.js";

const edge = 1000;

describe("route estimates", () => {
  it("names the hazard under a point and the expected asteroid damage", () => {
    const field = hazard("hazard-1", "asteroidField", 100, 100, 50);
    const nebula = hazard("hazard-2", "ionicNebula", 100, 100, 10);
    assert.deepEqual(
      hazardEffectsAt({ x: 100, y: 100 }, [field, nebula], edge).map((item) => item.kind),
      ["asteroidField", "ionicNebula"],
    );
    const risk = estimateHazardRisk({
      from: { x: 100, y: 50 },
      to: { x: 100, y: 150 },
      warp: 6,
      edge,
      hazards: [field, nebula],
      safeWarp: 4,
      perLyChance: 0.003,
      perHitDamage: 100,
      damageFactor: 0.8,
    });
    assert.ok(Math.abs(risk.expectedHits - 0.3) < 1e-9);
    assert.ok(Math.abs(risk.expectedDamage - 24) < 1e-9);
    assert.deepEqual(
      estimateHazardRisk({ ...{ from: { x: 100, y: 50 }, to: { x: 100, y: 150 }, warp: 4, edge, hazards: [field], safeWarp: 4, perLyChance: 0.003, perHitDamage: 100, damageFactor: 0.8 } }),
      { expectedHits: 0, expectedDamage: 0 },
    );
  });

  it("picks a wormhole when the jump is shorter than the direct trip", () => {
    const pair: WormholePair = {
      id: "wormhole-1",
      a: { x: 10, y: 10 },
      b: { x: 900, y: 10 },
      stability: "stable",
      yearsAtPosition: 0,
    };
    const shortcut = wormholeShortcut({ x: 12, y: 12 }, { x: 890, y: 12 }, [pair], edge);
    assert.equal(shortcut?.id, "wormhole-1");
    assert.ok((shortcut?.distance ?? 1000) < 800);
    assert.equal(wormholeShortcut({ x: 12, y: 12 }, { x: 40, y: 12 }, [pair], edge), null);
  });
});

function hazard(id: string, kind: Hazard["kind"], x: number, y: number, radius: number): Hazard {
  return { id, kind, x, y, radius, createdYear: 2400, activeFromYear: 2400, expiresYear: null };
}
