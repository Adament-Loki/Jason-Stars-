import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import type { Density, PlayerPositions, SizeName } from "@jason-stars/contracts";
import { boardDistance, createUniverse, homeworldCap } from "../src/index.js";
import { DENSITY_FACTORS, POSITION_FACTORS } from "../src/game-options.js";

const SIZES = ["small", "medium", "large", "huge"] as const satisfies readonly SizeName[];
const POSITIONS = ["close", "moderate", "farther", "distant"] as const satisfies readonly PlayerPositions[];
const DENSITIES = ["sparse", "normal", "dense", "packed"] as const satisfies readonly Density[];

describe("universe options", () => {
  it("keeps the factors in game.config.json", () => {
    const config = JSON.parse(readFileSync(new URL("../../tech-tree/scale42/game.config.json", import.meta.url), "utf8")) as {
      densityFactors: Record<Density, number>;
      positionFactors: Record<PlayerPositions, number>;
    };
    assert.deepEqual(DENSITY_FACTORS, config.densityFactors);
    assert.deepEqual(POSITION_FACTORS, config.positionFactors);
  });

  it("matches the default map when density is normal and positions are moderate", () => {
    for (const size of SIZES) {
      const plain = createUniverse({ size, seed: 7, players: 4 }).toDocument();
      const named = createUniverse({
        size,
        seed: 7,
        players: 4,
        density: "normal",
        playerPositions: "moderate",
      }).toDocument();
      assert.equal(JSON.stringify(named), JSON.stringify(plain));
    }
  });

  it("puts fewer planets on a sparse map than on a packed map", () => {
    for (const size of SIZES) {
      const sparse = createUniverse({ size, seed: 11, density: "sparse" });
      const packed = createUniverse({ size, seed: 11, density: "packed" });
      assert.ok(sparse.planets.length < packed.planets.length, `${size} sparse ${sparse.planets.length} packed ${packed.planets.length}`);
    }
  });

  it("spreads distant homeworlds farther than close ones", () => {
    for (const size of SIZES) {
      const close = minHomeworldGap(createUniverse({ size, seed: 5, playerPositions: "close" }));
      const distant = minHomeworldGap(createUniverse({ size, seed: 5, playerPositions: "distant" }));
      assert.ok(distant > close, `${size} close ${close} distant ${distant}`);
    }
  });

  it("seats every player for each size and position", () => {
    for (const size of SIZES) {
      for (const playerPositions of POSITIONS) {
        for (const density of DENSITIES) {
          const universe = createUniverse({
            size,
            seed: 3,
            players: homeworldCap(size),
            density,
            playerPositions,
          });
          assert.equal(universe.planets.filter((planet) => planet.homeworld).length, homeworldCap(size));
        }
      }
    }
  });
});

function minHomeworldGap(universe: ReturnType<typeof createUniverse>): number {
  const homes = universe.planets.filter((planet) => planet.homeworld);
  const edge = universe.size.x;
  let gap = Number.POSITIVE_INFINITY;
  for (let i = 0; i < homes.length; i += 1) {
    const home = homes[i];
    if (!home) continue;
    for (let j = i + 1; j < homes.length; j += 1) {
      const other = homes[j];
      if (!other) continue;
      gap = Math.min(gap, boardDistance(home.x, home.y, other.x, other.y, edge, edge));
    }
  }
  return gap;
}
