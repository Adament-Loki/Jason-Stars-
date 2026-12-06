/** Fixed field order. Tie breaks and the turn step both use this sequence. */
export const FIELDS = [
  "energy",
  "weapons",
  "propulsion",
  "construction",
  "electronics",
  "biotechnology",
  "miniaturization",
  "planetary",
] as const;

export type Field = (typeof FIELDS)[number];

export const FIELD_LABEL: Record<Field, string> = {
  energy: "Energy",
  weapons: "Weapons",
  propulsion: "Propulsion",
  construction: "Construction",
  electronics: "Electronics",
  biotechnology: "Biotechnology",
  miniaturization: "Miniaturization",
  planetary: "Planetary/Orbital",
};

export const CATEGORY_DIR: Record<string, string> = {
  Armor: "armor",
  Shield: "shield",
  BeamWeapon: "beam-weapon",
  Torpedo: "torpedo",
  Bomb: "bomb",
  Engine: "engine",
  Scanner: "scanner",
  Electrical: "electrical",
  Mechanical: "mechanical",
  MineLayer: "mine-layer",
  MineRobot: "mine-robot",
  Orbital: "orbital",
  PlanetaryDefense: "planetary-defense",
  PlanetaryScanner: "planetary-scanner",
  Terraforming: "terraforming",
  Planetary: "planetary",
};

export function emptyLevels(value = 0): Record<Field, number> {
  return {
    energy: value,
    weapons: value,
    propulsion: value,
    construction: value,
    electronics: value,
    biotechnology: value,
    miniaturization: value,
    planetary: value,
  };
}

export function isField(value: string): value is Field {
  return (FIELDS as readonly string[]).includes(value);
}
