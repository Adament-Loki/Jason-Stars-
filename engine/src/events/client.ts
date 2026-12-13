import type { RandomEventKind } from "@jason-stars/contracts";
import { hazardCopies, overlaysFromUniverse, wormholeSegments } from "./map.js";
import { estimateHazardRisk, hazardEffectsAt, wormholeShortcut } from "./route.js";
import { defaultEventSettings, eventPreset } from "./rates.js";

export { hazardCopies, overlaysFromUniverse, wormholeSegments };
export { estimateHazardRisk, hazardEffectsAt, wormholeShortcut };
export type { MapHazard, MapWormhole } from "./map.js";

export { defaultEventSettings, eventPreset };

export const EVENT_PRESET_NAMES = [
  { id: "allOff", label: "All off" },
  { id: "default", label: "Default" },
  { id: "allHigh", label: "All high" },
] as const;

export const EVENT_LABELS: Record<RandomEventKind, string> = {
  asteroidField: "Asteroid fields",
  ionicNebula: "Ionic nebulae",
  methaneCloud: "Methane clouds",
  wormhole: "Wormholes",
  asteroidCollision: "Asteroid collisions",
  mysteryTrader: "Mystery Trader",
  artifactDiscovery: "Artifact discovery",
  mineralDiscovery: "Mineral discovery",
  cometStrike: "Comet strikes",
  planetaryChange: "Planetary change",
};

export const EVENT_DESCRIPTIONS: Record<RandomEventKind, string> = {
  asteroidField: "Natural minefield. Damages ships that cross it.",
  ionicNebula: "Halves shields in battle. Cloaks stop working.",
  methaneCloud: "Torpedoes cannot fire in battle.",
  wormhole: "Pairs of mouths open and collapse during the game.",
  asteroidCollision: "A warned impact kills some colonists, damages industry, and leaves minerals.",
  mysteryTrader: "Mystery Traders visit now and then and trade for minerals.",
  artifactDiscovery: "The first colony on a world may find research points.",
  mineralDiscovery: "An owned world may gain a richer mineral deposit.",
  cometStrike: "A comet can strike a world and change what is on it.",
  planetaryChange: "A world's environment can shift on its own.",
};
