import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SEED_MAX, type MineralDeposit, type Planet, type SizeName } from "@jason-stars/contracts";
import {
  Universe,
  UniverseInputError,
  boardDistance,
  clusterRange,
  createUniverse,
  homeworldCap,
  homeworldSeparation,
  listUniverseSizes,
  wrapDelta,
  type Cluster,
} from "../src/index.js";
import { createRng } from "../src/rng.js";

const SIZES = ["small", "medium", "large", "huge"] as const satisfies readonly SizeName[];

const EDGES: Record<SizeName, number> = {
  small: 1000,
  medium: 1500,
  large: 2000,
  huge: 2500,
};

const RANGES: Record<SizeName, { min: number; max: number }> = {
  small: { min: 150, max: 300 },
  medium: { min: 338, max: 675 },
  large: { min: 600, max: 1200 },
  huge: { min: 938, max: 1875 },
};

const SEEDS = [0, 1, 2, 42, 99991];

describe("cluster range", () => {
  for (const size of SIZES) {
    it(`${size} uses the area-scaled count`, () => {
      assert.deepEqual(clusterRange(size), RANGES[size]);
    });
  }
});

describe("generated universes", () => {
  for (const size of SIZES) {
    for (const seed of SEEDS) {
      it(`${size} seed ${seed} follows the cluster rules`, () => {
        assertRules(createUniverse({ size, seed }));
      });
    }

    it(`${size} places the minimum and maximum cluster counts`, () => {
      const sparse = createUniverse({ size, seed: seedWithFirstDrawBelow(0.001) });
      const dense = createUniverse({ size, seed: seedWithFirstDrawAtLeast(0.999) });
      assert.equal(sparse.clusters.length, RANGES[size].min);
      assert.equal(dense.clusters.length, RANGES[size].max);
      assertRules(sparse);
      assertRules(dense);
    });
  }
});

describe("seed stability", () => {
  for (const size of SIZES) {
    it(`${size} repeats for the same seed and changes for another`, () => {
      const first = createUniverse({ size, seed: 1 });
      const second = createUniverse({ size, seed: 1 });
      const other = createUniverse({ size, seed: 2 });
      assert.deepEqual(first.toDocument(), second.toDocument());
      assert.deepEqual(first.clusters.map(clusterRecord), second.clusters.map(clusterRecord));
      assert.notDeepEqual(first.planets, other.planets);
      assert.notDeepEqual(
        first.clusters.map((cluster) => [cluster.centerX, cluster.centerY]),
        other.clusters.map((cluster) => [cluster.centerX, cluster.centerY]),
      );
    });
  }

  it("same seed and different size do not share an edge", () => {
    const small = createUniverse({ size: "small", seed: 7 });
    const huge = createUniverse({ size: "huge", seed: 7 });
    assert.equal(small.size.x, 1000);
    assert.equal(huge.size.x, 2500);
    assert.notDeepEqual(small.planets, huge.planets);
  });
});

describe("createUniverse input", () => {
  it("rejects a size or seed the contract does not allow", () => {
    assert.throws(
      () => createUniverse({ size: "tiny" as SizeName, seed: 1 }),
      (error: unknown) => error instanceof UniverseInputError && error.reason === "sizeUnknown",
    );
    for (const seed of [-1, 1.5, SEED_MAX + 1]) {
      assert.throws(
        () => createUniverse({ size: "small", seed }),
        (error: unknown) => error instanceof UniverseInputError && error.reason === "seedInvalid",
      );
    }
  });

  it("lists square edges for every size", () => {
    assert.deepEqual(
      listUniverseSizes(),
      SIZES.map((name) => ({
        name,
        x: EDGES[name],
        y: EDGES[name],
        wrapX: true,
        wrapY: true,
        maxPlayers: homeworldCap(name),
      })),
    );
  });
});

function assertRules(universe: Universe): void {
  const document = universe.toDocument();
  const { clusters } = universe;
  const range = RANGES[document.size.name];
  const edge = EDGES[document.size.name];
  assert.equal(Object.hasOwn(document, "clusters"), false);

  assert.equal(document.schema, "universe");
  assert.equal(document.schemaVersion, 1);
  assert.deepEqual(document.size, {
    name: document.size.name,
    x: edge,
    y: edge,
    wrapX: true,
    wrapY: true,
    maxPlayers: homeworldCap(document.size.name),
  });
  assert.deepEqual(document, universe.toDocument());
  assert.deepEqual(universe.wormholes, []);
  assert.deepEqual(universe.fleets, []);
  assert.deepEqual(universe.mysteryTraderFleets, []);
  assert.deepEqual(universe.mineFields, []);
  assert.ok(clusters.length >= range.min && clusters.length <= range.max);

  const planetsById = new Map(document.planets.map((planet) => [planet.id, planet]));
  const seen = new Set<string>();

  for (const planet of document.planets) {
    assert.deepEqual(Object.keys(planet).sort(), [
      "baseGravity",
      "baseRadiation",
      "baseTemperature",
      "boron",
      "germanium",
      "homeworld",
      "id",
      "iron",
      "name",
      "x",
      "y",
    ]);
    assert.match(planet.id, /^planet-[1-9]\d*$/);
    assert.match(planet.name, /^[A-Z][a-z]+(?: \d+)?$/);
    assertPlanetEnvironment(planet);
    assert.ok(planet.x >= 0 && planet.x <= edge, `${planet.id} x ${planet.x}`);
    assert.ok(planet.y >= 0 && planet.y <= edge, `${planet.id} y ${planet.y}`);
    assert.equal(seen.has(planet.id), false);
    seen.add(planet.id);
  }

  assertSeparated(clusters, edge);
  assertPlanetsSeparated(document.planets, edge);
  assertSeamIsClose(document.planets, edge);
  assertHomeworlds(document.planets, edge, homeworldCap(document.size.name));

  const owned = new Set<string>();
  for (const cluster of clusters) {
    assert.ok(cluster.radius >= 10 && cluster.radius <= 15, `radius ${cluster.radius}`);
    assert.ok(cluster.planetIds.length >= 1 && cluster.planetIds.length <= 6);
    for (const id of cluster.planetIds) {
      const planet = planetsById.get(id);
      assert.ok(planet, id);
      assert.equal(owned.has(id), false);
      owned.add(id);
      const distance = boardDistance(planet.x, planet.y, cluster.centerX, cluster.centerY, edge, edge);
      assert.ok(
        distance <= cluster.radius + 1e-6,
        `${id} is ${distance} ly from ${cluster.id}, radius ${cluster.radius}`,
      );
    }
    if (cluster.planetIds.length >= 6) {
      let farthest = 0;
      for (const id of cluster.planetIds) {
        const planet = planetsById.get(id);
        if (!planet) continue;
        farthest = Math.max(
          farthest,
          boardDistance(planet.x, planet.y, cluster.centerX, cluster.centerY, edge, edge),
        );
      }
      assert.ok(
        farthest >= cluster.radius - 1e-6,
        `${cluster.id} outline is ${farthest} ly out of radius ${cluster.radius}`,
      );
    }
  }

  assert.equal(owned.size, document.planets.length);
  assert.equal(new Set(document.planets.map((planet) => planet.name)).size, document.planets.length);
  assert.deepEqual(
    document.planets.map((planet) => planet.id),
    Array.from({ length: document.planets.length }, (_, index) => `planet-${index + 1}`),
  );
}

function assertPlanetEnvironment(planet: Planet): void {
  for (const value of [planet.baseRadiation, planet.baseGravity, planet.baseTemperature]) {
    assert.equal(Number.isInteger(value), true);
    assert.ok(value >= -200 && value <= 200, `${planet.id} environment ${value}`);
  }
  for (const deposit of [planet.iron, planet.boron, planet.germanium]) {
    assertMineral(planet.id, deposit);
  }
}

function assertMineral(id: string, deposit: MineralDeposit): void {
  assert.deepEqual(Object.keys(deposit).sort(), ["concentration", "surfaceKt"]);
  assert.equal(Number.isInteger(deposit.concentration), true);
  assert.ok(
    deposit.concentration >= 5 && deposit.concentration <= 100,
    `${id} concentration ${deposit.concentration}`,
  );
  const expected = ((deposit.concentration - 5) / 95) * 1500;
  assert.ok(
    Math.abs(deposit.surfaceKt - expected) < 1e-9,
    `${id} surface ${deposit.surfaceKt} for ${deposit.concentration}%`,
  );
}

function clusterRecord(cluster: Cluster): {
  id: string;
  centerX: number;
  centerY: number;
  radius: number;
  planetIds: readonly string[];
} {
  return {
    id: cluster.id,
    centerX: cluster.centerX,
    centerY: cluster.centerY,
    radius: cluster.radius,
    planetIds: cluster.planetIds,
  };
}

function assertSeparated(clusters: readonly Cluster[], edge: number): void {
  const cell = 58;
  const buckets = new Map<string, Cluster[]>();

  for (const cluster of clusters) {
    for (const x of [cluster.centerX - edge, cluster.centerX, cluster.centerX + edge]) {
      for (const y of [cluster.centerY - edge, cluster.centerY, cluster.centerY + edge]) {
        const gx = Math.floor(x / cell);
        const gy = Math.floor(y / cell);
        for (let j = gy - 2; j <= gy + 2; j += 1) {
          for (let i = gx - 2; i <= gx + 2; i += 1) {
            const nearby = buckets.get(`${i},${j}`);
            if (!nearby) continue;
            for (const other of nearby) {
              if (other === cluster) continue;
              const distance = boardDistance(other.centerX, other.centerY, cluster.centerX, cluster.centerY, edge, edge);
              assert.ok(distance >= 58 - 1e-6, `${other.id} and ${cluster.id} are ${distance} ly apart`);
            }
          }
        }
      }
    }
    for (const x of [cluster.centerX - edge, cluster.centerX, cluster.centerX + edge]) {
      for (const y of [cluster.centerY - edge, cluster.centerY, cluster.centerY + edge]) {
        const key = `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
        const list = buckets.get(key);
        if (list) list.push(cluster);
        else buckets.set(key, [cluster]);
      }
    }
  }
}

function assertHomeworlds(planets: readonly Planet[], edge: number, count: number): void {
  const homes = planets.filter((planet) => planet.homeworld);
  assert.equal(homes.length, count);
  const floor = homeworldSeparation(edge, count);
  let minX = edge;
  let maxX = 0;
  let minY = edge;
  let maxY = 0;

  for (let i = 0; i < homes.length; i += 1) {
    const home = homes[i];
    if (!home) continue;
    minX = Math.min(minX, home.x);
    maxX = Math.max(maxX, home.x);
    minY = Math.min(minY, home.y);
    maxY = Math.max(maxY, home.y);
    for (let j = i + 1; j < homes.length; j += 1) {
      const other = homes[j];
      if (!other) continue;
      const distance = boardDistance(home.x, home.y, other.x, other.y, edge, edge);
      assert.ok(distance >= floor - 1e-6, `${home.id} and ${other.id} are ${distance} ly apart`);
    }
  }

  assert.ok(maxX - minX >= edge * 0.7, `homeworlds span ${maxX - minX} ly across`);
  assert.ok(maxY - minY >= edge * 0.7, `homeworlds span ${maxY - minY} ly down`);
}

function assertPlanetsSeparated(planets: readonly Planet[], edge: number): void {
  const cell = 4;
  const buckets = new Map<string, Planet[]>();

  for (const planet of planets) {
    for (const x of [planet.x - edge, planet.x, planet.x + edge]) {
      for (const y of [planet.y - edge, planet.y, planet.y + edge]) {
        const gx = Math.floor(x / cell);
        const gy = Math.floor(y / cell);
        for (let j = gy - 2; j <= gy + 2; j += 1) {
          for (let i = gx - 2; i <= gx + 2; i += 1) {
            const nearby = buckets.get(`${i},${j}`);
            if (!nearby) continue;
            for (const other of nearby) {
              if (other === planet) continue;
              const distance = boardDistance(other.x, other.y, planet.x, planet.y, edge, edge);
              assert.ok(distance >= 4.6 - 1e-6, `${other.id} and ${planet.id} are ${distance} ly apart`);
            }
          }
        }
      }
    }
    for (const x of [planet.x - edge, planet.x, planet.x + edge]) {
      for (const y of [planet.y - edge, planet.y, planet.y + edge]) {
        const key = `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
        const list = buckets.get(key);
        if (list) list.push(planet);
        else buckets.set(key, [planet]);
      }
    }
  }
}

function assertSeamIsClose(planets: readonly Planet[], edge: number): void {
  assert.ok(seamGap(planets, edge, "x") < 58, "planets across the side seam are too far apart");
  assert.ok(seamGap(planets, edge, "y") < 58, "planets across the top seam are too far apart");
}

function seamGap(planets: readonly Planet[], edge: number, axis: "x" | "y"): number {
  let nearest = Number.POSITIVE_INFINITY;
  for (const low of planets) {
    if (low[axis] > 40) continue;
    for (const high of planets) {
      if (high[axis] < edge - 40) continue;
      if (Math.abs(low[axis] - high[axis]) < edge / 2) continue;
      nearest = Math.min(nearest, Math.abs(wrapDelta(low[axis] - high[axis], edge)));
    }
  }
  return nearest;
}

function seedWithFirstDrawBelow(limit: number): number {
  for (let seed = 0; seed < 200_000; seed += 1) {
    if (createRng(seed)() < limit) return seed;
  }
  throw new Error("no sparse seed");
}

function seedWithFirstDrawAtLeast(limit: number): number {
  for (let seed = 0; seed < 200_000; seed += 1) {
    if (createRng(seed)() >= limit) return seed;
  }
  throw new Error("no dense seed");
}
