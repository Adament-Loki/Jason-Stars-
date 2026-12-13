import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { rollArtifact } from "../src/events/artifacts.js";
import { defaultEventsConfig } from "../src/events/config.js";
import { eventPreset } from "../src/events/rates.js";
import { estimateHazardRisk } from "../src/events/route.js";
import { eventStream } from "../src/events/streams.js";
import { mysteryTraderSpawns } from "../src/events/trader.js";
import { collapseWormholes } from "../src/events/wormholes.js";
import { cometDue, planetaryChangeDue } from "../src/events/yearly.js";

const root = dirname(fileURLToPath(import.meta.url));

describe("event goldens", () => {
  it("matches the locked year-2410 snapshot", () => {
    const config = defaultEventsConfig;
    const settings = eventPreset("default");
    const snapshot = {
      collapse: collapseWormholes({
        pairs: [{ id: "wormhole-1", a: { x: 10, y: 10 }, b: { x: 800, y: 800 }, stability: "average", yearsAtPosition: 0 }],
        rng: eventStream("golden:2410:collapse"),
        config,
      }),
      artifact: rollArtifact({ firstColonization: true, nextLevelCost: 8000, rng: eventStream("golden:artifact"), settings, config }),
      trader: mysteryTraderSpawns({ year: 2440, startYear: 2400, tradersAlive: 0, rng: eventStream("golden:trader"), settings, config }),
      comet: cometDue({ year: 2410, startYear: 2400, rng: eventStream("golden:comet"), settings, config }),
      planetary: planetaryChangeDue({ year: 2410, rng: eventStream("golden:planetary"), settings, config }),
      risk: estimateHazardRisk({
        from: { x: 100, y: 50 },
        to: { x: 100, y: 150 },
        warp: 6,
        edge: 1000,
        hazards: [{ id: "hazard-1", kind: "asteroidField", x: 100, y: 100, radius: 50, createdYear: 2400, activeFromYear: 2400, expiresYear: null }],
        safeWarp: 4,
        perLyChance: 0.003,
        perHitDamage: 100,
        damageFactor: 0.8,
      }),
    };
    const golden = JSON.parse(readFileSync(join(root, "golden/events-year-2410.json"), "utf8"));
    assert.deepEqual(snapshot, golden);
  });
});
