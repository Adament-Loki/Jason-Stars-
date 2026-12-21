import { isSeed, isSizeName, type Density, type Planet, type PlayerPositions, type RandomEventSettings, type SizeName } from "@jason-stars/contracts";
import { wrapCoordinate } from "./board.js";
import { placeClusterCenters } from "./cluster-layout.js";
import { Cluster } from "./cluster.js";
import { MAX_CLUSTER_RADIUS, MIN_CLUSTER_RADIUS } from "./layout-rules.js";
import { DENSITY_FACTORS, POSITION_FACTORS, isDensity, isPlayerPositions } from "./game-options.js";
import { homeworldSeparation, placeHomeworlds } from "./homeworlds.js";
import { describePlanet } from "./planet-details.js";
import { CLUSTER_SHAPES, placeClusterPlanets } from "./planet-layout.js";
import { defaultEventsConfig } from "./events/config.js";
import { eventsChangeTheMap, placeInitialHazards } from "./events/place-hazards.js";
import { createRng } from "./rng.js";
import { clusterRange, edgeFor, homeworldCap } from "./sizes.js";
import { Universe } from "./universe.js";
import { UniverseInputError } from "./universe-input-error.js";

/**
 * Builds one universe from a size and a seed.
 * The same pair always produces the same planets and clusters.
 * Positions are drawn first. Each cluster is one of several outlines and
 * holds at most six planets. A planet that crosses an edge continues on the
 * opposite side. Names, base environment, and minerals are drawn afterward,
 * so those rolls do not move a planet. Homeworlds are chosen last, one per
 * seated player. The count defaults to the size's player cap and never
 * exceeds it. They spread across the map, using the shorter way around
 * either seam. Changing the player count does not move planets.
 * A size, seed, or player count outside the contract throws
 * {@link UniverseInputError} before any placement runs.
 */
export function createUniverse(input: {
  size: SizeName;
  seed: number;
  players?: number;
  events?: RandomEventSettings;
  density?: Density;
  playerPositions?: PlayerPositions;
}): Universe {
  if (!isSizeName(input.size)) throw new UniverseInputError("sizeUnknown");
  if (!isSeed(input.seed)) throw new UniverseInputError("seedInvalid");
  const cap = homeworldCap(input.size);
  const players = input.players ?? cap;
  if (!Number.isInteger(players) || players < 1 || players > cap) {
    throw new UniverseInputError("playersInvalid");
  }
  const density = input.density ?? "normal";
  const playerPositions = input.playerPositions ?? "moderate";
  if (!isDensity(density) || !isPlayerPositions(playerPositions)) {
    throw new UniverseInputError("bodyInvalid");
  }

  const edge = edgeFor(input.size);
  const base = clusterRange(input.size);
  const factor = DENSITY_FACTORS[density];
  const range = {
    min: Math.round(base.min * factor),
    max: Math.round(base.max * factor),
  };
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
      placed.push({ id, x: wrapCoordinate(slot.x, edge), y: wrapCoordinate(slot.y, edge) });
      planetIds.push(id);
    }

    clusters.push(new Cluster(`cluster-${index + 1}`, center.x, center.y, radius, planetIds));
  }

  const taken = new Set<string>();
  const detailed = placed.map((planet) => ({ ...planet, ...describePlanet(rng, taken) }));
  const placedHomes = playerPositions === "moderate"
    ? { planets: placeHomeworlds(detailed, players, rng, edge, edge).planets, relaxed: false }
    : placeHomeworlds(detailed, players, rng, edge, edge, {
      minSeparation: homeworldSeparation(edge, players) * POSITION_FACTORS[playerPositions],
      prefer: playerPositions === "close" ? "nearest" : "farthest",
    });
  const planets = placedHomes.planets;
  const events =
    input.events && eventsChangeTheMap(input.events)
      ? placeInitialHazards({
          seed: input.seed,
          edge,
          planets,
          homeworlds: planets.filter((planet) => planet.homeworld),
          settings: input.events,
          config: defaultEventsConfig,
        })
      : undefined;

  return new Universe({
    size: input.size,
    seed: input.seed,
    planets,
    clusters,
    ...(events === undefined ? {} : { events }),
    ...(placedHomes.relaxed ? { homeworldsRelaxed: true } : {}),
  });
}
