import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { Ajv2020 } from "ajv/dist/2020.js";
import { createUniverse } from "../src/create-universe.js";
import { defaultEventsConfig } from "../src/events/config.js";
import { eventPreset } from "../src/events/rates.js";
import { edgeFor } from "../src/sizes.js";
import { boardDistance } from "../src/board.js";
import type { EventRate, Hazard, RandomEventSettings, SizeName } from "@jason-stars/contracts";

const SIZES: SizeName[] = ["small", "medium", "large", "huge"];
const RATES: EventRate[] = ["off", "low", "medium", "high"];

describe("initial hazards and wormholes", () => {
  it("is deterministic and leaves planets alone", () => {
    const events = spatial("medium");
    const first = createUniverse({ size: "small", seed: 7, players: 4, events });
    const second = createUniverse({ size: "small", seed: 7, players: 4, events });
    const plain = createUniverse({ size: "small", seed: 7, players: 4 });
    assert.deepEqual(first.toDocument(), second.toDocument());
    assert.deepEqual(first.planets, plain.planets);
    assert.deepEqual(
      first.clusters.map((cluster) => cluster.planetIds),
      plain.clusters.map((cluster) => cluster.planetIds),
    );
    assert.equal(Object.hasOwn(plain.toDocument(), "hazards"), false);
  });

  it("matches the rate table for every size", () => {
    for (const size of SIZES) {
      for (const rate of RATES) {
        const universe = createUniverse({ size, seed: 3, events: spatial(rate) });
        const edge = edgeFor(size);
        const hazards = universe.hazards;
        assert.equal(count(hazards, "asteroidField"), expected(defaultEventsConfig.hazards.asteroidField.initialPerMly2[rate], edge), `${size} ${rate} asteroids`);
        assert.equal(count(hazards, "ionicNebula"), expected(defaultEventsConfig.hazards.ionicNebula.initialPerMly2[rate], edge), `${size} ${rate} nebulae`);
        assert.equal(count(hazards, "methaneCloud"), expected(defaultEventsConfig.hazards.methaneCloud.initialPerMly2[rate], edge), `${size} ${rate} clouds`);
        assert.equal(universe.wormholePairs.length, expected(defaultEventsConfig.wormhole.initialPairsPerMly2[rate], edge), `${size} ${rate} wormholes`);
      }
    }
    const sample = createUniverse({ size: "small", seed: 3, events: spatial("medium") });
    assert.deepEqual(
      [count(sample.hazards, "asteroidField"), count(sample.hazards, "ionicNebula"), count(sample.hazards, "methaneCloud"), sample.wormholePairs.length],
      [4, 2, 2, 4],
    );
  });

  it("keeps hazard discs off homeworlds and wormhole mouths clear", () => {
    for (let seed = 1; seed <= 20; seed += 1) {
      const universe = createUniverse({ size: "small", seed, events: spatial("high") });
      const edge = universe.size.x;
      const homes = universe.planets.filter((planet) => planet.homeworld);
      for (const hazard of universe.hazards) {
        for (const home of homes) {
          assert.ok(
            boardDistance(hazard.x, hazard.y, home.x, home.y, edge, edge) > hazard.radius + 60,
            `seed ${seed} ${hazard.id}`,
          );
        }
      }
      const minSep = 0.25 * edge;
      for (const pair of universe.wormholePairs) {
        assert.ok(boardDistance(pair.a.x, pair.a.y, pair.b.x, pair.b.y, edge, edge) >= minSep);
        for (const mouth of [pair.a, pair.b]) {
          for (const planet of universe.planets) {
            assert.ok(boardDistance(mouth.x, mouth.y, planet.x, planet.y, edge, edge) > 6);
          }
          for (const home of homes) {
            assert.ok(boardDistance(mouth.x, mouth.y, home.x, home.y, edge, edge) > 60);
          }
        }
      }
    }
  });

  it("does not move asteroid fields when the nebula rate changes", () => {
    const low = spatial("medium");
    const high = spatial("medium");
    high.rates.ionicNebula = "high";
    const before = createUniverse({ size: "medium", seed: 11, events: low });
    const after = createUniverse({ size: "medium", seed: 11, events: high });
    assert.deepEqual(
      before.hazards.filter((hazard) => hazard.kind === "asteroidField"),
      after.hazards.filter((hazard) => hazard.kind === "asteroidField"),
    );
    assert.notDeepEqual(
      before.hazards.filter((hazard) => hazard.kind === "ionicNebula"),
      after.hazards.filter((hazard) => hazard.kind === "ionicNebula"),
    );
  });

  it("is byte-identical when every rate is off", () => {
    for (const size of SIZES) {
      const plain = createUniverse({ size, seed: 2, players: 2 }).toDocument();
      const off = createUniverse({ size, seed: 2, players: 2, events: eventPreset("allOff") }).toDocument();
      assert.deepEqual(off, plain);
    }
  });

  it("matches the universe schema", () => {
    const schema = JSON.parse(readFileSync(new URL("../../contracts/schema/universe.schema.json", import.meta.url), "utf8")) as object;
    const ajv = new Ajv2020({ allErrors: true, strict: true });
    ajv.addSchema(schema);
    const validate = ajv.compile({
      $ref: "https://github.com/Adament-Loki/Jason-Stars-/contracts/schema/universe.schema.json#/$defs/universe",
    });
    const document = createUniverse({ size: "small", seed: 1, events: spatial("medium") }).toDocument();
    assert.equal(validate(document), true, ajv.errorsText(validate.errors));
  });
});

function spatial(rate: EventRate): RandomEventSettings {
  const settings = eventPreset("allOff");
  settings.rates.asteroidField = rate;
  settings.rates.ionicNebula = rate;
  settings.rates.methaneCloud = rate;
  settings.rates.wormhole = rate;
  return settings;
}

function expected(perMly2: number, edge: number): number {
  return Math.round((perMly2 * edge * edge) / defaultEventsConfig.mly2);
}

function count(hazards: readonly Hazard[], kind: Hazard["kind"]): number {
  return hazards.filter((hazard) => hazard.kind === kind).length;
}
