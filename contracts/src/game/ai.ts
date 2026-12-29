export const PERSONA_PRESETS = ["balanced", "expansionist", "industrialist", "technologist", "militarist"] as const;
export type PersonaPreset = (typeof PERSONA_PRESETS)[number];
export type PersonaChoice = PersonaPreset | "random" | "custom";

export const RESEARCH_FIELDS = [
  "energy",
  "weapons",
  "propulsion",
  "construction",
  "electronics",
  "biotechnology",
  "miniaturization",
  "planetary",
] as const;
export type Field8 = (typeof RESEARCH_FIELDS)[number];

export type PersonaAxes = { research: number; expansion: number; aggression: number };

export type AiPersona = {
  choice: PersonaChoice;
  axes: PersonaAxes;
  researchFieldWeights?: Partial<Record<Field8, number>>;
  resolvedPreset?: PersonaPreset;
};

export type SeatAi = { persona: AiPersona };

export const PERSONA_AXES: Record<PersonaPreset, PersonaAxes> = {
  balanced: { research: 50, expansion: 50, aggression: 40 },
  technologist: { research: 90, expansion: 40, aggression: 30 },
  expansionist: { research: 50, expansion: 90, aggression: 25 },
  militarist: { research: 50, expansion: 35, aggression: 90 },
  industrialist: { research: 50, expansion: 45, aggression: 25 },
};

export function personaFor(choice: PersonaChoice): AiPersona {
  if (choice === "random" || choice === "custom") {
    return { choice, axes: { ...PERSONA_AXES.balanced } };
  }
  return { choice, axes: { ...PERSONA_AXES[choice] } };
}
