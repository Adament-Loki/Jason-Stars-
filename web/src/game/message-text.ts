import type { GameEvent, PlayerView } from "@jason-stars/contracts";

export const MESSAGE_ICON = {
  fleet: "Fleet",
  planet: "Planet",
  battle: "Battle",
  research: "Research",
  production: "Production",
  mine: "Mine",
  event: "Event",
  mail: "Mail",
  trader: "Trader",
  player: "Player",
} as const;

export type MessageCategory = keyof typeof MESSAGE_ICON;

/** Every game-message type the engine can emit, including random events and Mystery Traders. */
export const EMITTED_MESSAGE_TYPES = [
  "orderSkipped",
  "playerResigned",
  "message",
  "battle",
  "bombed",
  "planetLost",
  "radiatingDieoff",
  "fleetIdle",
  "remoteMineSkipped",
  "remoteMined",
  "colonizeSkipped",
  "artifactFound",
  "scoopFuel",
  "outOfFuel",
  "overwarpLoss",
  "fleetArrived",
  "wormholeJump",
  "stargateFailed",
  "stargateJump",
  "fleetColonized",
  "fleetScrapped",
  "fleetsMerged",
  "invaded",
  "mineHit",
  "minesLaidFailed",
  "minesLaid",
  "minesSwept",
  "packetHit",
  "packetCaught",
  "packetLaunched",
  "production",
  "productionBlocked",
  "shipsBuilt",
  "starbaseBuilt",
  "techLevel",
  "partUnlocked",
  "ilEnvironment",
  "asteroidHit",
  "playerDied",
  "terraformed",
  "alchemy",
  "victory",
  "wormholeMoved",
  "hazardDetected",
  "hazardGone",
  "hazardDamage",
  "hazardEntered",
  "wormholeDetected",
  "wormholeCollapsed",
  "asteroidWarning",
  "asteroidImpact",
  "mineralDiscovery",
  "cometStrike",
  "planetaryChange",
  "mtCourseChanged",
  "mtAnotherPass",
  "mtLeft",
  "mtAlreadyRewarded",
  "mtMetNoReward",
  "mtMet",
  "mtSpawned",
] as const;

export type EmittedMessageType = (typeof EMITTED_MESSAGE_TYPES)[number];

const FIELD_LABEL: Record<string, string> = {
  energy: "Energy",
  weapons: "Weapons",
  propulsion: "Propulsion",
  construction: "Construction",
  electronics: "Electronics",
  biotechnology: "Biotechnology",
  miniaturization: "Miniaturization",
  planetary: "Planetary",
};

const AXIS_LABEL: Record<string, string> = {
  grav: "gravity",
  temp: "temperature",
  rad: "radiation",
};

export function messageCategory(type: string): MessageCategory {
  if (type === "message") return "mail";
  if (type === "battle") return "battle";
  if (type.startsWith("mt")) return "trader";
  if (type === "techLevel" || type === "partUnlocked") return "research";
  if (type === "production" || type === "productionBlocked" || type === "shipsBuilt" || type === "starbaseBuilt" || type === "orderSkipped") {
    return "production";
  }
  if (type.startsWith("mine") || type === "minesLaid" || type === "minesLaidFailed" || type === "minesSwept") return "mine";
  if (type === "playerResigned" || type === "playerDied" || type === "victory") return "player";
  if (
    type === "bombed"
    || type === "planetLost"
    || type === "invaded"
    || type === "terraformed"
    || type === "alchemy"
    || type === "ilEnvironment"
    || type === "artifactFound"
    || type === "mineralDiscovery"
    || type === "asteroidWarning"
    || type === "asteroidImpact"
    || type === "cometStrike"
    || type === "planetaryChange"
    || type === "packetHit"
    || type === "packetCaught"
    || type === "packetLaunched"
    || type === "remoteMined"
  ) {
    return "planet";
  }
  if (
    type.startsWith("hazard")
    || type.startsWith("wormhole")
    || type.startsWith("asteroid")
  ) {
    return "event";
  }
  return "fleet";
}

/** Friendly sentence for one game message. Never returns the raw event type. */
export function messageText(event: GameEvent, view: PlayerView): string {
  const payload = event.payload;
  const existing = typeof payload.text === "string" ? payload.text.trim() : "";
  if (existing) return existing;

  switch (event.type) {
    case "orderSkipped":
      return typeof payload.message === "string" && payload.message.trim()
        ? payload.message
        : `An order was skipped${planetSuffix(view, payload.planetId)}.`;
    case "playerResigned":
      return `${playerName(view, payload.playerNum)} resigned.`;
    case "message":
      return mailText(view, payload);
    case "battle":
      return `A battle was fought${locationSuffix(view, payload.locationId)}.`;
    case "bombed":
      return `${planetName(view, payload.planetId)} was bombed: ${numberOr(payload.colonistsKilled, 0).toLocaleString()} colonists killed.`;
    case "planetLost":
      return `${planetName(view, payload.planetId)} was lost${reasonSuffix(payload.reason)}.`;
    case "radiatingDieoff":
      return `${fleetName(view, payload.fleetId)} lost ${numberOr(payload.colonists, 0).toLocaleString()} colonists to radiation.`;
    case "fleetIdle":
      return `${fleetName(view, payload.fleetId)} has been idle for ${numberOr(payload.idleTurns, 0)} turns.`;
    case "remoteMineSkipped":
      return `${fleetName(view, payload.fleetId)} could not remote mine because it has no mining ships.`;
    case "remoteMined":
      return `${fleetName(view, payload.fleetId)} remote mined ${planetName(view, payload.planetId)}.`;
    case "colonizeSkipped":
      return colonizeSkippedText(view, payload);
    case "artifactFound":
      return `Colonists on ${planetName(view, payload.planetId)} unearthed an alien artifact worth ${numberOr(payload.points, 0)} research points in ${fieldLabel(payload.field)}.`;
    case "scoopFuel":
      return `${fleetName(view, payload.fleetId)} scooped ${numberOr(payload.fuel, 0)} mg of fuel.`;
    case "outOfFuel":
      return `${fleetName(view, payload.fleetId)} ran out of fuel at warp ${numberOr(payload.warp, 0)}.`;
    case "overwarpLoss":
      return `${fleetName(view, payload.fleetId)} lost ${numberOr(payload.ships, 0)} ships from overwarp at warp ${numberOr(payload.warp, 0)}.`;
    case "fleetArrived":
      return `${fleetName(view, payload.fleetId)} arrived at ${arrivalPlace(view, payload)}.`;
    case "wormholeJump":
      return `${fleetName(view, payload.fleetId)} jumped through a wormhole.`;
    case "stargateFailed":
      return `${fleetName(view, payload.fleetId)} could not use the stargate${stargateReason(payload.reason)}.`;
    case "stargateJump":
      return `${fleetName(view, payload.fleetId)} jumped to ${planetName(view, payload.planetId)}${damageSuffix(payload.damagePercent)}.`;
    case "fleetColonized":
      return `${fleetName(view, payload.fleetId)} colonized ${planetName(view, payload.planetId)}.`;
    case "fleetScrapped":
      return `${fleetName(view, payload.fleetId)} was scrapped${planetSuffix(view, payload.planetId)}.`;
    case "fleetsMerged":
      return `${fleetName(view, payload.fleetId)} merged into ${fleetName(view, payload.targetFleetId)}.`;
    case "invaded":
      return invadedText(view, payload);
    case "mineHit":
      return `${fleetName(view, payload.fleetId)} hit a minefield: ${numberOr(payload.damage, 0)} damage, ${numberOr(payload.shipsLost, 0)} ships lost.`;
    case "minesLaidFailed":
      return `${fleetName(view, payload.fleetId)} could not lay mines.`;
    case "minesLaid":
      return `${fleetName(view, payload.fleetId)} laid ${numberOr(payload.mines, 0)} mines.`;
    case "minesSwept":
      return `${numberOr(payload.mines, 0)} mines were swept.`;
    case "packetHit":
      return `A mineral packet hit ${planetName(view, payload.planetId)} and killed ${numberOr(payload.killed, 0).toLocaleString()} colonists.`;
    case "packetCaught":
      return `${planetName(view, payload.planetId)} caught a mineral packet.`;
    case "packetLaunched":
      return `${planetName(view, payload.planetId)} launched a mineral packet toward ${planetName(view, payload.destPlanetId)}.`;
    case "production":
      return `${planetName(view, payload.planetId)} produced ${numberOr(payload.resources, 0)} resources.`;
    case "productionBlocked":
      return `${planetName(view, payload.planetId)} could not finish ${designName(view, payload.designId)}${blockReason(payload.reason)}.`;
    case "shipsBuilt":
      return `${planetName(view, payload.planetId)} built ${numberOr(payload.quantity, 0)} ${designName(view, payload.designId)}.`;
    case "starbaseBuilt":
      return `${planetName(view, payload.planetId)} built a ${designName(view, payload.designId)}.`;
    case "techLevel":
      return `${fieldLabel(payload.field)} research reached level ${numberOr(payload.level, 0)}.`;
    case "partUnlocked":
      return `${typeof payload.name === "string" && payload.name.trim() ? payload.name : "A new part"} is now available.`;
    case "ilEnvironment":
      return `${planetName(view, payload.planetId)} shifted ${axisLabel(payload.axis)}.`;
    case "asteroidHit":
      return `${fleetName(view, payload.fleetId)} was hit by asteroids for ${numberOr(payload.damage, 0)} damage.`;
    case "playerDied":
      return `${playerName(view, payload.playerNum)} has been eliminated.`;
    case "terraformed":
      return `${planetName(view, payload.planetId)} terraformed ${axisLabel(payload.axis)} to ${numberOr(payload.value, 0)}.`;
    case "alchemy":
      return `${planetName(view, payload.planetId)} ran alchemy and gained ${numberOr(payload.minerals, 0)} kT of each mineral.`;
    case "victory":
      return victoryText(view, payload.winners);
    case "wormholeMoved":
      return "A wormhole moved.";
    case "hazardDetected":
      return "Scanners detected a hazard.";
    case "hazardGone":
      return "A known hazard is gone.";
    case "hazardDamage":
      return "A fleet struck an asteroid field.";
    case "hazardEntered":
      return "A fleet entered a hazard.";
    case "wormholeDetected":
      return "Scanners detected a wormhole.";
    case "wormholeCollapsed":
      return "A wormhole collapsed.";
    case "asteroidWarning":
      return "An asteroid is on course for a planet.";
    case "asteroidImpact":
      return "An asteroid struck a planet.";
    case "mineralDiscovery":
      return "Miners struck a rich new deposit.";
    case "cometStrike":
      return "A comet struck a planet.";
    case "planetaryChange":
      return "A planet's environment shifted.";
    case "mtCourseChanged":
      return "The Mystery Trader changed course.";
    case "mtAnotherPass":
      return "The Mystery Trader is making another pass.";
    case "mtLeft":
      return "The Mystery Trader has left the universe.";
    case "mtAlreadyRewarded":
      return "The Mystery Trader has already rewarded you.";
    case "mtMetNoReward":
      return "The Mystery Trader wants more minerals.";
    case "mtMet":
      return "The Mystery Trader completed a trade.";
    case "mtSpawned":
      return "A Mystery Trader has entered the universe.";
    default:
      return "Something happened this year.";
  }
}

function mailText(view: PlayerView, payload: Record<string, unknown>): string {
  const from = playerName(view, payload.from);
  const text = typeof payload.text === "string" ? payload.text : "";
  return text ? `${from}: ${text}` : `${from} sent a message.`;
}

function colonizeSkippedText(view: PlayerView, payload: Record<string, unknown>): string {
  const fleet = fleetName(view, payload.fleetId);
  if (payload.reason === "notOrbiting") return `${fleet} could not colonize because it is not orbiting a planet.`;
  if (payload.reason === "owned") return `${fleet} could not colonize ${planetName(view, payload.planetId)} because it is already owned.`;
  if (payload.reason === "noColonists") return `${fleet} could not colonize ${planetName(view, payload.planetId)} because it has no colonists.`;
  return `${fleet} could not colonize.`;
}

function invadedText(view: PlayerView, payload: Record<string, unknown>): string {
  const planet = planetName(view, payload.planetId);
  const attacker = playerName(view, payload.attacker);
  if (payload.successful === true) return `${attacker} invaded ${planet} successfully.`;
  return `${attacker} invaded ${planet} and failed.`;
}

function victoryText(view: PlayerView, winners: unknown): string {
  if (!Array.isArray(winners) || winners.length === 0) return "The game is over.";
  const names = winners.map((num) => playerName(view, num));
  return `${names.join(" and ")} won the game.`;
}

function fleetName(view: PlayerView, fleetId: unknown): string {
  if (typeof fleetId !== "string") return "A fleet";
  const fleet = view.fleets.find((item) => item.id === fleetId);
  if (!fleet) return "A fleet";
  return fleet.owned ? fleet.name : "A seen fleet";
}

function planetName(view: PlayerView, planetId: unknown): string {
  if (typeof planetId !== "string") return "a planet";
  const planet = view.planets.find((item) => item.id === planetId);
  if (!planet || (!planet.owned && !planet.intel)) return "a planet";
  return planet.name;
}

function playerName(view: PlayerView, playerNum: unknown): string {
  if (typeof playerNum !== "number") return "A player";
  return view.players.find((player) => player.num === playerNum)?.name ?? "A player";
}

function designName(view: PlayerView, designId: unknown): string {
  if (typeof designId !== "string") return "a design";
  return view.designs.own.find((design) => design.id === designId)?.name
    ?? view.designs.intel.find((design) => design.id === designId)?.name
    ?? "a design";
}

function arrivalPlace(view: PlayerView, payload: Record<string, unknown>): string {
  const fleet = typeof payload.fleetId === "string" ? view.fleets.find((item) => item.id === payload.fleetId) : undefined;
  if (fleet?.owned && fleet.orbiting) return planetName(view, fleet.orbiting);
  const x = typeof payload.x === "number" ? payload.x : fleet?.x;
  const y = typeof payload.y === "number" ? payload.y : fleet?.y;
  if (typeof x === "number" && typeof y === "number") {
    const planet = view.planets.find((item) => item.x === x && item.y === y && (item.owned || item.intel));
    if (planet) return planet.name;
    return `${x}, ${y}`;
  }
  return "its destination";
}

function locationSuffix(view: PlayerView, locationId: unknown): string {
  if (typeof locationId !== "string") return "";
  const name = planetName(view, locationId);
  return name === "a planet" ? "" : ` at ${name}`;
}

function planetSuffix(view: PlayerView, planetId: unknown): string {
  if (typeof planetId !== "string") return "";
  return ` at ${planetName(view, planetId)}`;
}

function reasonSuffix(reason: unknown): string {
  if (reason === "bombed") return " to bombing";
  if (reason === "invaded") return " to invasion";
  return "";
}

function stargateReason(reason: unknown): string {
  if (reason === "friend") return " because the destination is not friendly";
  if (reason === "limit") return " because the stargate limit was reached";
  if (reason === "gate") return " because the gate could not send it";
  return "";
}

function damageSuffix(damage: unknown): string {
  return typeof damage === "number" && damage > 0 ? ` and took ${damage}% damage` : "";
}

function blockReason(reason: unknown): string {
  if (reason === "tech") return " because the tech is not ready";
  if (reason === "dock") return " because the starbase dock is busy";
  return "";
}

function fieldLabel(field: unknown): string {
  return typeof field === "string" ? (FIELD_LABEL[field] ?? "Research") : "Research";
}

function axisLabel(axis: unknown): string {
  return typeof axis === "string" ? (AXIS_LABEL[axis] ?? "environment") : "environment";
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}
