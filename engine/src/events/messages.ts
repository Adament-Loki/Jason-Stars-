export type EventMessage = { type: string; audience: string; text: string };

export function hazardDetectedMessage(input: { source: string; kindLabel: string; radius: number; x: number; y: number }): EventMessage {
  return {
    type: "hazardDetected",
    audience: "detecting player",
    text: `Scanners at ${input.source} detect ${input.kindLabel}, ${input.radius} ly across, near (${input.x}, ${input.y}).`,
  };
}

export function hazardGoneMessage(input: { kindLabel: string; x: number; y: number }): EventMessage {
  return {
    type: "hazardGone",
    audience: "players who had it in intel",
    text: `The ${input.kindLabel} near (${input.x}, ${input.y}) is gone.`,
  };
}

export function hazardDamageMessage(input: { fleet: string; x: number; y: number; damage: number; shipsLost: number }): EventMessage {
  return {
    type: "hazardDamage",
    audience: "fleet owner",
    text: `${input.fleet} struck an asteroid field near (${input.x}, ${input.y}): ${input.damage} damage, ${input.shipsLost} ships lost.`,
  };
}

export function hazardEnteredMessage(input: { fleet: string; kindLabel: string; effectLine: string }): EventMessage {
  return {
    type: "hazardEntered",
    audience: "fleet owner",
    text: `${input.fleet} entered ${input.kindLabel}. ${input.effectLine}`,
  };
}

export function wormholeDetectedMessage(input: { source: string; x: number; y: number }): EventMessage {
  return {
    type: "wormholeDetected",
    audience: "detecting player",
    text: `Scanners at ${input.source} detect a wormhole mouth near (${input.x}, ${input.y}).`,
  };
}

export function wormholeCollapsedMessage(input: { x: number; y: number }): EventMessage {
  return {
    type: "wormholeCollapsed",
    audience: "players who see it gone",
    text: `The wormhole near (${input.x}, ${input.y}) has collapsed.`,
  };
}

export function asteroidWarningMessage(input: { planet: string; years: number }): EventMessage {
  return {
    type: "asteroidWarning",
    audience: "owner and scanning players",
    text: `An asteroid is on course for ${input.planet}. Impact expected in ${input.years} year.`,
  };
}

export function asteroidImpactMessage(input: {
  planet: string;
  popKilled: number;
  factoryLoss: number;
  mineLoss: number;
  defenseLoss: number;
  ironKt: number;
  boronKt: number;
  germaniumKt: number;
  ironConc: number;
  boronConc: number;
  germaniumConc: number;
}): EventMessage {
  return {
    type: "asteroidImpact",
    audience: "owner and scanning players",
    text: `An asteroid struck ${input.planet}: ${input.popKilled} colonists killed, factories -${input.factoryLoss}, mines -${input.mineLoss}, defences -${input.defenseLoss}, minerals added: +${input.ironKt} kT ironium, +${input.boronKt} kT boranium, +${input.germaniumKt} kT germanium, concentration now ${input.ironConc}% / ${input.boronConc}% / ${input.germaniumConc}%.`,
  };
}

export function mineralDiscoveryMessage(input: { planet: string; mineral: string; from: number; to: number; kt: number }): EventMessage {
  return {
    type: "mineralDiscovery",
    audience: "owner",
    text: `Miners on ${input.planet} struck a rich new ${input.mineral} deposit: concentration ${input.from}% to ${input.to}%, +${input.kt} kT on the surface.`,
  };
}

export function artifactFoundMessage(input: { planet: string; points: number; field: string }): EventMessage {
  return {
    type: "artifactFound",
    audience: "colonizer",
    text: `Colonists on ${input.planet} unearthed an alien artifact. It adds ${input.points} research points in ${input.field}.`,
  };
}

export function cometStrikeMessage(input: { planet: string; size: string }): EventMessage {
  return {
    type: "cometStrike",
    audience: "all players",
    text: `A ${input.size} comet struck ${input.planet}.`,
  };
}

export function planetaryChangeMessage(input: { planet: string; axis: string; amount: number }): EventMessage {
  return {
    type: "planetaryChange",
    audience: "owner",
    text: `${input.planet} shifted ${input.axis} by ${input.amount}.`,
  };
}

export function mysteryTraderMessage(type: string, text: string): EventMessage {
  return { type, audience: type.startsWith("mtMet") ? "meeting player" : "all", text };
}
