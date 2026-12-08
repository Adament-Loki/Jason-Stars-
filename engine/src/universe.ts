import {
  SCHEMA_VERSION,
  isSeed,
  isSizeName,
  type Fleet,
  type MineField,
  type MysteryTraderFleet,
  type Planet,
  type Size,
  type SizeName,
  type Universe as UniverseDocument,
  type Wormhole,
} from "@jason-stars/contracts";
import { Cluster } from "./cluster.js";
import { edgeFor, homeworldCap } from "./sizes.js";
import { UniverseInputError } from "./universe-input-error.js";

/**
 * Parts the generator has already placed.
 * The constructor does not move planets. It only accepts a finished layout.
 */
export type UniverseParts = {
  size: SizeName;
  seed: number;
  planets: readonly Planet[];
  clusters: readonly Cluster[];
};

/**
 * One generated map.
 * This is the engine’s universe. Wormholes, fleets, mystery traders, and
 * mine fields are part of the object and stay empty until a later slice
 * places them. Clusters stay here and are left off the stored document.
 */
export class Universe {
  readonly #size: Size;
  readonly #seed: number;
  readonly #planets: readonly Planet[];
  readonly #clusters: readonly Cluster[];
  readonly #wormholes: readonly Wormhole[];
  readonly #fleets: readonly Fleet[];
  readonly #mysteryTraderFleets: readonly MysteryTraderFleet[];
  readonly #mineFields: readonly MineField[];

  /**
   * Assembles a universe from a finished layout.
   * Rejects a size or seed the contract does not allow.
   * Planet records are copied, including each mineral deposit, so the
   * caller cannot move a planet or change its environment later.
   */
  constructor(parts: UniverseParts) {
    if (!isSizeName(parts.size)) throw new UniverseInputError("sizeUnknown");
    if (!isSeed(parts.seed)) throw new UniverseInputError("seedInvalid");

    const edge = edgeFor(parts.size);
    this.#size = Object.freeze({
      name: parts.size,
      x: edge,
      y: edge,
      wrapX: true,
      wrapY: true,
      maxPlayers: homeworldCap(parts.size),
    });
    this.#seed = parts.seed;
    this.#planets = Object.freeze(parts.planets.map((planet) => copyPlanet(planet)));
    this.#clusters = Object.freeze([...parts.clusters]);
    this.#wormholes = Object.freeze([]);
    this.#fleets = Object.freeze([]);
    this.#mysteryTraderFleets = Object.freeze([]);
    this.#mineFields = Object.freeze([]);
  }

  /** Map name and edge length in light years. */
  get size(): Size {
    return this.#size;
  }

  /** Seed that reproduces this map. */
  get seed(): number {
    return this.#seed;
  }

  /** Planets on the map, each with its position, name, environment, minerals, and homeworld flag. */
  get planets(): readonly Planet[] {
    return this.#planets;
  }

  /** Generation groups. These are not part of the stored document. */
  get clusters(): readonly Cluster[] {
    return this.#clusters;
  }

  /** Wormholes. Empty until a later slice places them. */
  get wormholes(): readonly Wormhole[] {
    return this.#wormholes;
  }

  /** Fleets. Empty until a later slice places them. */
  get fleets(): readonly Fleet[] {
    return this.#fleets;
  }

  /** Mystery trader fleets. Empty until a later slice places them. */
  get mysteryTraderFleets(): readonly MysteryTraderFleet[] {
    return this.#mysteryTraderFleets;
  }

  /** Mine fields. Empty until a later slice places them. */
  get mineFields(): readonly MineField[] {
    return this.#mineFields;
  }

  /**
   * The universe document the server stores and the client draws.
   * Clusters are left out. The returned planets are copies.
   */
  toDocument(): UniverseDocument {
    return {
      schema: "universe",
      schemaVersion: SCHEMA_VERSION,
      size: { ...this.#size },
      seed: this.#seed,
      planets: this.#planets.map((planet) => copyPlanet(planet)),
      wormholes: [...this.#wormholes],
      fleets: [...this.#fleets],
      mysteryTraderFleets: [...this.#mysteryTraderFleets],
      mineFields: [...this.#mineFields],
    };
  }
}

/**
 * Copies one planet and its mineral deposits.
 */
function copyPlanet(planet: Planet): Planet {
  return Object.freeze({
    ...planet,
    iron: Object.freeze({ ...planet.iron }),
    boron: Object.freeze({ ...planet.boron }),
    germanium: Object.freeze({ ...planet.germanium }),
  });
}
