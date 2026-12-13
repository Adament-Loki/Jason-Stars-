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
