import {
  ATTRIBUTE_MAX,
  ATTRIBUTE_MIN,
  CONCENTRATION_MAX,
  CONCENTRATION_MIN,
  SURFACE_MAX_KT,
  type MineralDeposit,
  type Planet,
} from "@jason-stars/contracts";

/**
 * The name and the creation-time environment of one planet.
 * Position and id are assigned by the layout, not here.
 */
export type PlanetEnvironment = Pick<
  Planet,
  "name" | "baseRadiation" | "baseGravity" | "baseTemperature" | "iron" | "boron" | "germanium"
>;

const ONSETS = ["b", "br", "c", "d", "f", "g", "h", "j", "k", "l", "m", "n", "p", "r", "s", "t", "v", "w", "z"];
const VOWELS = ["a", "e", "i", "o", "u"];
const CODAS = ["", "n", "r", "s", "l", "m", "th"];

/**
 * Rolls one planet's name, base environment, and minerals.
 * Draw order is the name, then base radiation, gravity, and temperature,
 * then iron, boron, and germanium concentration.
 * Concentration is an integer percent from 5 through 100. Surface kilotons
 * follow that percent. `taken` records names so the next planet does not
 * reuse one. The name is generated. A lookup table can replace it later.
 */
export function describePlanet(rng: () => number, taken: Set<string>): PlanetEnvironment {
  return {
    name: planetName(rng, taken),
    baseRadiation: rollAttribute(rng),
    baseGravity: rollAttribute(rng),
    baseTemperature: rollAttribute(rng),
    iron: depositFrom(rng),
    boron: depositFrom(rng),
    germanium: depositFrom(rng),
  };
}

/**
 * Integer environment value from -200 through 200.
 * A generator draw of 0 is -200. A draw just under 1 is 200.
 */
export function rollAttribute(rng: () => number): number {
  const span = ATTRIBUTE_MAX - ATTRIBUTE_MIN + 1;
  return ATTRIBUTE_MIN + Math.floor(rng() * span);
}

/**
 * Integer concentration from 5 through 100 percent.
 * A generator draw of 0 is 5. A draw just under 1 is 100.
 */
export function rollConcentration(rng: () => number): number {
  const span = CONCENTRATION_MAX - CONCENTRATION_MIN + 1;
  return CONCENTRATION_MIN + Math.floor(rng() * span);
}

/**
 * Surface kilotons for a concentration percent.
 * 5% is 0 kt and 100% is 1,500 kt. Values between those ends sit on that line.
 */
export function surfaceKt(concentration: number): number {
  const span = CONCENTRATION_MAX - CONCENTRATION_MIN;
  return ((concentration - CONCENTRATION_MIN) / span) * SURFACE_MAX_KT;
}

/**
 * Builds a two-syllable name and keeps it unique within `taken`.
 * A repeat gets a numeric suffix. The suffix does not draw from `rng`.
 */
function planetName(rng: () => number, taken: Set<string>): string {
  const raw = syllable(rng) + syllable(rng);
  let name = raw.charAt(0).toUpperCase() + raw.slice(1);
  if (taken.has(name)) {
    let suffix = 2;
    while (taken.has(`${name} ${suffix}`)) suffix += 1;
    name = `${name} ${suffix}`;
  }
  taken.add(name);
  return name;
}

/**
 * One syllable: an onset, a vowel, and an optional coda.
 */
function syllable(rng: () => number): string {
  return pick(ONSETS, rng) + pick(VOWELS, rng) + pick(CODAS, rng);
}

/**
 * Picks one entry with `rng` in [0, 1).
 */
function pick<T>(items: readonly T[], rng: () => number): T {
  const item = items[Math.floor(rng() * items.length)];
  if (item === undefined) throw new Error("empty pick");
  return item;
}

/**
 * One mineral deposit. Surface kilotons are derived from the rolled percent.
 */
function depositFrom(rng: () => number): MineralDeposit {
  const concentration = rollConcentration(rng);
  return { concentration, surfaceKt: surfaceKt(concentration) };
}
