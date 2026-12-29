import type { GameSettings } from "./settings.js";
import type { Seat } from "./seat.js";

export type Relation = "friend" | "neutral" | "enemy";

export type InitialRelation = {
  from: number;
  to: number;
  relation: Relation;
  source: "team" | "alliance" | "computerAlliances" | "default";
  locked: boolean;
};

export type InitialDiplomacy = {
  schema: "initialDiplomacy";
  schemaVersion: 1;
  relations: InitialRelation[];
};

export function buildInitialDiplomacy(settings: GameSettings, seats: readonly Seat[]): InitialDiplomacy {
  const relations: InitialRelation[] = [];
  for (const from of seats) {
    for (const to of seats) {
      if (from.num === to.num) continue;
      relations.push({ from: from.num, to: to.num, ...pairRelation(settings, from, to) });
    }
  }
  return { schema: "initialDiplomacy", schemaVersion: 1, relations };
}

function pairRelation(
  settings: GameSettings,
  from: Seat,
  to: Seat,
): Pick<InitialRelation, "relation" | "source" | "locked"> {
  if (from.team !== null && from.team === to.team) {
    return { relation: "friend", source: "team", locked: true };
  }
  if (from.alliance !== null && from.alliance === to.alliance) {
    return { relation: "friend", source: "alliance", locked: false };
  }
  if (
    settings.computerAlliances &&
    from.kind === "ai" &&
    to.kind === "ai" &&
    from.team === null &&
    to.team === null
  ) {
    return { relation: "friend", source: "computerAlliances", locked: false };
  }
  if (from.kind === "human" || to.kind === "human") {
    return { relation: "enemy", source: "default", locked: false };
  }
  return { relation: "neutral", source: "default", locked: false };
}
