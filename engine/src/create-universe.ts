import { isSeed, isSizeName, type Planet, type SizeName } from "@jason-stars/contracts";
import { wrapCoordinate } from "./board.js";
import { placeClusterCenters } from "./cluster-layout.js";
import { Cluster } from "./cluster.js";
import { MAX_CLUSTER_RADIUS, MIN_CLUSTER_RADIUS } from "./layout-rules.js";
import { designateHomeworlds, edgeClusterPlanetIds } from "./homeworlds.js";
import { describePlanet } from "./planet-details.js";
import { CLUSTER_SHAPES, placeClusterPlanets } from "./planet-layout.js";
import { createRng } from "./rng.js";
import { clusterRange, edgeFor, homeworldCap } from "./sizes.js";
import { Universe } from "./universe.js";
import { UniverseInputError } from "./universe-input-error.js";

/**
 * Builds one universe from a size and a seed.
 * The same pair always produces the same planets and clusters.
 * Positions are drawn first. Each cluster is one of several outlines and
 * holds at most six planets. A planet that crosses the left or right edge
 * continues on the other side. Names, base environment, and minerals are drawn
 * afterward, so those rolls do not move a planet. Homeworlds are chosen last,
 * one per player at the size's player cap. They spread across the map, using
 * the shorter way around the side seam, and skip the last cluster before the
 * top or bottom.
 * A size or seed outside the contract throws {@link UniverseInputError}
 * before any placement runs.
 */
export function createUniverse(input: { size: SizeName; seed: number }): Universe {
  if (!isSizeName(input.size)) throw new UniverseInputError("sizeUnknown");
  if (!isSeed(input.seed)) throw new UniverseInputError("seedInvalid");

  const edge = edgeFor(input.size);
  const range = clusterRange(input.size);
  const rng = createRng(input.seed);
  const clusterCount = range.min + Math.floor(rng() * (range.max - range.min + 1));
  const centers = placeClusterCenters(edge, clusterCount, rng);
  const clusters: Cluster[] = [];
  const placed: Array<Pick<Planet, "id" | "x" | "y">> = [];
  let planetNumber = 1;

  for (let index = 0; index < centers.length; index += 1) {
    const center = centers[index];
    if (!center) throw new Error("missing cluster center");
    const radius = MIN_CLUSTER_RADIUS + rng() * (MAX_CLUSTER_RADIUS - MIN_CLUSTER_RADIUS);
    const planetCount = 1 + Math.floor(rng() * 6);
    const shape = CLUSTER_SHAPES[Math.floor(rng() * CLUSTER_SHAPES.length)];
    if (!shape) throw new Error("missing cluster shape");
    const angle = rng() * Math.PI * 2;
    const slots = placeClusterPlanets(center.x, center.y, radius, planetCount, shape, angle);

    const planetIds: string[] = [];
    for (const slot of slots) {
      const id = `planet-${planetNumber}`;
      planetNumber += 1;
      placed.push({ id, x: wrapCoordinate(slot.x, edge), y: slot.y });
      planetIds.push(id);
    }

    clusters.push(new Cluster(`cluster-${index + 1}`, center.x, center.y, radius, planetIds));
  }

  const taken = new Set<string>();
  const detailed = placed.map((planet) => ({ ...planet, ...describePlanet(rng, taken) }));
  const planets = designateHomeworlds(
    detailed,
    homeworldCap(input.size),
    rng,
    edgeClusterPlanetIds(clusters, edge),
    edge,
  );

  return new Universe({ size: input.size, seed: input.seed, planets, clusters });
}
