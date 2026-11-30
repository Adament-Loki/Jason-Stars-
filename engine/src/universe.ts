import {
  SCHEMA_VERSION,
  isSeed,
  isSizeName,
  type SizeName,
  type Universe,
} from "@jason-stars/contracts";
import { createRng } from "./rng.js";

/**
 * Cluster counts keep the small map's density and scale with area.
 * Small is 150–300 clusters on a 1,000 ly square. Every other size
 * multiplies that range by (edge / 1000)^2 and rounds to the nearest
 * integer. Half values round away from zero, so 337.5 becomes 338
 * and 937.5 becomes 938.
 *
 * Centers are a seeded subset of a hex lattice 50 ly apart, inset by
 * the maximum cluster radius (15 ly) so a planet stays inside the
 * square. Each center then tries a few seeded steps of up to 18 ly.
 * A step is kept only when the center stays inside the inset and at
 * least 50 ly from every other center. Planets in a cluster sit on a
 * 4 ly hex lattice inside a disk of radius 10–15 ly, so no two planets
 * are closer than 4 ly. Clusters are not part of the universe document.
 */
const SMALL_EDGE = 1000;
const SMALL_CLUSTER_MIN = 150;
const SMALL_CLUSTER_MAX = 300;

const MIN_CLUSTER_RADIUS = 10;
const MAX_CLUSTER_RADIUS = 15;
const MIN_PLANET_SEPARATION = 4;
const MIN_CENTER_SEPARATION = 50;
const BORDER = MAX_CLUSTER_RADIUS;

const RELAX_ROUNDS = 4;
const RELAX_TRIES = 8;
const RELAX_RADIUS = 18;

const EDGES: Record<SizeName, number> = {
  small: 1000,
  medium: 1500,
  large: 2000,
  huge: 2500,
};

export type Cluster = {
  id: string;
  centerX: number;
  centerY: number;
  radius: number;
  planetIds: string[];
};

export type GeneratedUniverse = {
  universe: Universe;
  clusters: Cluster[];
};

export class UniverseInputError extends Error {
  readonly reason: "sizeUnknown" | "seedInvalid";

  constructor(reason: "sizeUnknown" | "seedInvalid") {
    super(reason);
    this.name = "UniverseInputError";
    this.reason = reason;
  }
}

export function clusterRange(size: SizeName): { min: number; max: number } {
  const scale = (EDGES[size] / SMALL_EDGE) ** 2;
  return {
    min: Math.round(SMALL_CLUSTER_MIN * scale),
    max: Math.round(SMALL_CLUSTER_MAX * scale),
  };
}

export function listUniverseSizes(): Array<{ name: SizeName; x: number; y: number }> {
  return (Object.keys(EDGES) as SizeName[]).map((name) => {
    const edge = EDGES[name];
    return { name, x: edge, y: edge };
  });
}

export function createUniverse(input: { size: SizeName; seed: number }): GeneratedUniverse {
  if (!isSizeName(input.size)) throw new UniverseInputError("sizeUnknown");
  if (!isSeed(input.seed)) throw new UniverseInputError("seedInvalid");

  const edge = EDGES[input.size];
  const range = clusterRange(input.size);
  const rng = createRng(input.seed);
  const clusterCount = range.min + Math.floor(rng() * (range.max - range.min + 1));
  const centers = relaxCenters(
    shuffle(hexLattice(edge), rng)
      .slice(0, clusterCount)
      .map((center) => ({ x: center.x, y: center.y })),
    edge,
    rng,
  );

  if (centers.length !== clusterCount) {
    throw new Error(`placed ${centers.length} clusters, needed ${clusterCount}`);
  }

  const clusters: Cluster[] = [];
  const planets: Universe["planets"] = [];
  let planetNumber = 1;

  for (let index = 0; index < centers.length; index += 1) {
    const center = centers[index];
    if (!center) throw new Error("missing cluster center");
    const radius = MIN_CLUSTER_RADIUS + rng() * (MAX_CLUSTER_RADIUS - MIN_CLUSTER_RADIUS);
    const planetCount = 1 + Math.floor(rng() * 8);
    const slots = shuffle(planetSlots(center.x, center.y, radius), rng).slice(0, planetCount);
    if (slots.length !== planetCount) {
      throw new Error(`placed ${slots.length} planets, needed ${planetCount}`);
    }
    const planetIds: string[] = [];

    for (const slot of slots) {
      const id = `planet-${planetNumber}`;
      planetNumber += 1;
      planets.push({ id, x: slot.x, y: slot.y });
      planetIds.push(id);
    }

    clusters.push({
      id: `cluster-${index + 1}`,
      centerX: center.x,
      centerY: center.y,
      radius,
      planetIds,
    });
  }

  const universe: Universe = {
    schema: "universe",
    schemaVersion: SCHEMA_VERSION,
    size: { name: input.size, x: edge, y: edge },
    seed: input.seed,
    planets,
    wormholes: [],
    fleets: [],
    mysteryTraderFleets: [],
    mineFields: [],
  };

  return { universe, clusters };
}

type Center = { x: number; y: number };

function hexLattice(edge: number): Center[] {
  const rowHeight = (MIN_CENTER_SEPARATION * Math.sqrt(3)) / 2;
  const limit = edge - BORDER;
  const centers: Center[] = [];

  for (let row = 0; ; row += 1) {
    const y = BORDER + row * rowHeight;
    if (y > limit) break;
    const xOffset = (row % 2) * (MIN_CENTER_SEPARATION / 2);
    for (let x = BORDER + xOffset; x <= limit; x += MIN_CENTER_SEPARATION) {
      centers.push({ x, y });
    }
  }

  return centers;
}

function shuffle<T>(items: T[], rng: () => number): T[] {
  for (let index = items.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(rng() * (index + 1));
    const current = items[index];
    const other = items[swap];
    if (current === undefined || other === undefined) continue;
    items[index] = other;
    items[swap] = current;
  }
  return items;
}

function relaxCenters(centers: Center[], edge: number, rng: () => number): Center[] {
  const index = new CenterIndex(edge);
  for (const center of centers) index.insert(center);

  for (let round = 0; round < RELAX_ROUNDS; round += 1) {
    for (const center of centers) {
      for (let attempt = 0; attempt < RELAX_TRIES; attempt += 1) {
        const angle = rng() * Math.PI * 2;
        const distance = Math.sqrt(rng()) * RELAX_RADIUS;
        const x = center.x + Math.cos(angle) * distance;
        const y = center.y + Math.sin(angle) * distance;
        if (x < BORDER || y < BORDER || x > edge - BORDER || y > edge - BORDER) continue;
        if (!index.keepsSeparation(x, y, center)) continue;
        index.move(center, x, y);
        break;
      }
    }
  }

  return centers;
}

function planetSlots(centerX: number, centerY: number, radius: number): Center[] {
  // A step a millionth of a ly over 4 keeps subtraction from landing
  // a neighbor under 4 in floating point.
  const spacing = MIN_PLANET_SEPARATION + 1e-6;
  const rowHeight = (spacing * Math.sqrt(3)) / 2;
  const rowLimit = Math.ceil(radius / rowHeight);
  const colLimit = Math.ceil(radius / spacing);
  const slots: Center[] = [];

  for (let row = -rowLimit; row <= rowLimit; row += 1) {
    const y = centerY + row * rowHeight;
    const xOffset = (Math.abs(row) % 2) * (spacing / 2);
    for (let col = -colLimit; col <= colLimit; col += 1) {
      const x = centerX + xOffset + col * spacing;
      const dx = x - centerX;
      const dy = y - centerY;
      if (dx * dx + dy * dy <= radius * radius) slots.push({ x, y });
    }
  }

  return slots;
}

class CenterIndex {
  private readonly cell: number;
  private readonly cols: number;
  private readonly rows: number;
  private readonly buckets: Center[][];

  constructor(edge: number) {
    this.cell = MIN_CENTER_SEPARATION / Math.SQRT2;
    this.cols = Math.max(1, Math.ceil(edge / this.cell));
    this.rows = Math.max(1, Math.ceil(edge / this.cell));
    this.buckets = Array.from({ length: this.cols * this.rows }, () => []);
  }

  insert(center: Center): void {
    this.bucket(center.x, center.y).push(center);
  }

  move(center: Center, x: number, y: number): void {
    const from = this.bucket(center.x, center.y);
    const at = from.indexOf(center);
    if (at < 0) throw new Error("center missing from index");
    from.splice(at, 1);
    center.x = x;
    center.y = y;
    this.bucket(x, y).push(center);
  }

  keepsSeparation(x: number, y: number, ignore: Center): boolean {
    const col = Math.floor(x / this.cell);
    const row = Math.floor(y / this.cell);
    const min2 = MIN_CENTER_SEPARATION * MIN_CENTER_SEPARATION;

    for (let j = Math.max(0, row - 2); j <= Math.min(this.rows - 1, row + 2); j += 1) {
      for (let i = Math.max(0, col - 2); i <= Math.min(this.cols - 1, col + 2); i += 1) {
        const bucket = this.buckets[j * this.cols + i];
        if (!bucket) continue;
        for (const other of bucket) {
          if (other === ignore) continue;
          const dx = other.x - x;
          const dy = other.y - y;
          if (dx * dx + dy * dy < min2) return false;
        }
      }
    }

    return true;
  }

  private bucket(x: number, y: number): Center[] {
    const col = clampIndex(Math.floor(x / this.cell), this.cols);
    const row = clampIndex(Math.floor(y / this.cell), this.rows);
    const bucket = this.buckets[row * this.cols + col];
    if (!bucket) throw new Error("center index out of range");
    return bucket;
  }
}

function clampIndex(index: number, length: number): number {
  if (index < 0) return 0;
  if (index >= length) return length - 1;
  return index;
}
