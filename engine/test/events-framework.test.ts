import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { EVENT_RATES, RANDOM_EVENT_KINDS } from "@jason-stars/contracts";
import { defaultEventsConfig, resolveEventsConfig } from "../src/events/config.js";
import { EVENT_HOOKS } from "../src/events/hooks.js";
import { runRandomEvents, step20HandlerIds } from "../src/events/framework.js";
import {
  defaultEventSettings,
  eventPreset,
  rateValue,
  upgradeLegacyEventSettings,
} from "../src/events/rates.js";
import { drawCount, eventStream } from "../src/events/streams.js";

describe("event config", () => {
  it("matches tech-tree/scale42/events.config.json", () => {
    const file = JSON.parse(
      readFileSync(new URL("../../tech-tree/scale42/events.config.json", import.meta.url), "utf8"),
    ) as unknown;
    assert.deepEqual(file, defaultEventsConfig);
  });

  it("deep-merges a partial over the defaults", () => {
    const resolved = resolveEventsConfig({
      hazards: {
        asteroidField: { damageFactor: 0.5 },
      },
    } as Partial<typeof defaultEventsConfig>);
    assert.equal(resolved.hazards.asteroidField.damageFactor, 0.5);
    assert.equal(resolved.hazards.asteroidField.hitChanceFactor, defaultEventsConfig.hazards.asteroidField.hitChanceFactor);
    assert.equal(resolved.mysteryTrader.maxTraders.medium, 5);
  });
});

describe("event rates", () => {
  it("reads every rate from a table", () => {
    const table = { off: 0, low: 1, medium: 2, high: 3 };
    for (const rate of EVENT_RATES) assert.equal(rateValue(table, rate), table[rate]);
  });

  it("builds the three presets", () => {
    for (const kind of RANDOM_EVENT_KINDS) {
      assert.equal(eventPreset("allOff").rates[kind], "off");
      assert.equal(eventPreset("default").rates[kind], "medium");
      assert.equal(eventPreset("allHigh").rates[kind], "high");
    }
    assert.deepEqual(defaultEventSettings(), eventPreset("default"));
  });

  it("upgrades the old booleans", () => {
    assert.equal(upgradeLegacyEventSettings({ randomEvents: false }).rates.cometStrike, "off");
    assert.equal(upgradeLegacyEventSettings({ randomEvents: true }).rates.wormhole, "medium");
    const traderOff = upgradeLegacyEventSettings({ randomEvents: true, mysteryTrader: false });
    assert.equal(traderOff.rates.mysteryTrader, "off");
    assert.equal(traderOff.rates.asteroidField, "medium");
    assert.equal(upgradeLegacyEventSettings({ randomEvents: false, mysteryTrader: false }).rates.mysteryTrader, "off");
  });
});

describe("event streams", () => {
  it("draws a count from the fractional part and always consumes one roll", () => {
    const seen: number[] = [];
    const rng = () => {
      seen.push(1);
      return 0.4;
    };
    assert.equal(drawCount(rng, 0), 0);
    assert.equal(drawCount(() => 0.49, 0.5), 1);
    assert.equal(drawCount(() => 0.5, 0.5), 0);
    assert.equal(drawCount(() => 0, 2), 2);
    assert.equal(drawCount(() => 0, 2.999), 3);
    assert.equal(drawCount(() => 0.9999, 2.999), 2);
    assert.deepEqual(seen, [1]);
  });

  it("keeps streams independent of each other and of a rate change", () => {
    const first = draws(eventStream("seed:events:init:asteroidField"), 4);
    const again = draws(eventStream("seed:events:init:asteroidField"), 4);
    assert.deepEqual(again, first);
    const other = draws(eventStream("seed:events:init:ionicNebula"), 4);
    assert.notDeepEqual(other, first);

    const left = eventStream("seed:events:init:asteroidField");
    const opened = left();
    draws(eventStream("seed:events:init:ionicNebula"), 3);
    const rate = rateValue(defaultEventsConfig.hazards.ionicNebula.initialPerMly2, "high");
    assert.equal(rate, 4);
    const rest = draws(left, 3);
    const fresh = eventStream("seed:events:init:asteroidField");
    fresh();
    assert.deepEqual(rest, draws(fresh, 3));
    assert.equal(opened, eventStream("seed:events:init:asteroidField")());
  });
});

describe("step 20 framework", () => {
  it("runs handlers in the fixed sub-order and leaves the context alone", () => {
    assert.deepEqual(step20HandlerIds(), [
      "dropExpiredHazards",
      "spawnHazards",
      "collapseWormholes",
      "spawnWormholes",
      "asteroidCollision",
      "cometStrike",
      "planetaryChange",
      "mineralDiscovery",
    ]);
    const ctx = { year: 2401, seedKey: "game:2401" };
    runRandomEvents(ctx);
    assert.deepEqual(ctx, { year: 2401, seedKey: "game:2401" });
    assert.deepEqual(
      EVENT_HOOKS.filter((hook) => hook.step === "20").map((hook) => hook.id),
      step20HandlerIds(),
    );
    assert.equal(EVENT_HOOKS.filter((hook) => hook.step === "20").every((hook) => hook.wired === true), true);
    assert.equal(EVENT_HOOKS.find((hook) => hook.id === "resolveAsteroidHits")?.wired, true);
    assert.equal(EVENT_HOOKS.find((hook) => hook.id === "detectHazards")?.wired, true);
  });
});

function draws(rng: () => number, count: number): number[] {
  return Array.from({ length: count }, () => rng());
}
