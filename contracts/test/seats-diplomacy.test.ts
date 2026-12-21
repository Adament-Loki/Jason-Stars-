import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  buildInitialDiplomacy,
  defaultGameSettings,
  parseGameConfig,
  personaFor,
  validateSeats,
  withUniqueRaceNames,
  type GameConfig,
  type Seat,
} from "../src/index.js";

const parsed = parseGameConfig(JSON.parse(readFileSync(new URL("../../tech-tree/scale42/game.config.json", import.meta.url), "utf8")));
if (!parsed.ok) throw new Error("config");
const config: GameConfig = parsed.value;

describe("seats and diplomacy", () => {
  it("requires exactly one human seat", () => {
    const settings = game(2);
    assert.equal(validateSeats(settings, [ai(1), ai(2)]).some((problem) => problem.path === "seats.humanCount"), true);
    assert.equal(validateSeats(settings, [human(1), human(2)]).some((problem) => problem.path === "seats.humanCount"), true);
    assert.deepEqual(validateSeats(settings, [human(1), ai(2)]), []);
  });

  it("requires a race on every seat and suffixes a repeated race name", () => {
    const settings = game(2);
    const missing = human(1, { raceSnapshot: {}, raceMeta: { name: "", plural: "", portrait: 0, sigil: 0, handicapPoints: 0, prt: "" } });
    assert.equal(validateSeats(settings, [missing, ai(2)]).some((problem) => problem.path === "seats.0.race"), true);
    const named = withUniqueRaceNames([
      human(1, { raceMeta: { name: "New race", plural: "New races", portrait: 0, sigil: 0, handicapPoints: 0, prt: "HE" } }),
      ai(2, { raceMeta: { name: "New race", plural: "New races", portrait: 0, sigil: 0, handicapPoints: 0, prt: "AR" } }),
    ]);
    assert.equal(named[0]?.raceMeta.name, "New race");
    assert.equal(named[1]?.raceMeta.name, "New race (2)");
    assert.equal(named[1]?.raceSnapshot.name, "New race (2)");
  });

  it("locks teammates as friends and leaves alliance friends breakable", () => {
    const settings = game(3);
    const seats = [human(1, { team: "A" }), ai(2, { team: "A" }), ai(3, { alliance: "1" })];
    const diplomacy = buildInitialDiplomacy(settings, seats);
    assert.deepEqual(relation(diplomacy.relations, 1, 2), { relation: "friend", source: "team", locked: true });
    const allied = buildInitialDiplomacy(settings, [human(1, { alliance: "1" }), ai(2, { alliance: "1" }), ai(3)]);
    assert.deepEqual(relation(allied.relations, 1, 2), { relation: "friend", source: "alliance", locked: false });
  });

  it("rejects teammates in two different alliance groups", () => {
    const settings = game(2);
    const problems = validateSeats(settings, [human(1, { team: "A", alliance: "1" }), ai(2, { team: "A", alliance: "2" })]);
    assert.equal(problems.some((problem) => problem.path === "seats.alliance"), true);
  });

  it("makes unteamed AI pairs friends when computer alliances are on", () => {
    const settings = { ...game(4), computerAlliances: true };
    const seats = [
      human(1),
      ai(2),
      ai(3),
      ai(4, { team: "B" }),
    ];
    const diplomacy = buildInitialDiplomacy(settings, seats);
    assert.deepEqual(relation(diplomacy.relations, 2, 3), { relation: "friend", source: "computerAlliances", locked: false });
    assert.equal(relation(diplomacy.relations, 2, 4).source, "default");
    assert.deepEqual(relation(diplomacy.relations, 1, 2), { relation: "enemy", source: "default", locked: false });
  });

  it("defaults to human enemy and AI neutral", () => {
    const settings = game(3);
    const diplomacy = buildInitialDiplomacy(settings, [human(1), ai(2), ai(3)]);
    assert.deepEqual(relation(diplomacy.relations, 1, 2), { relation: "enemy", source: "default", locked: false });
    assert.deepEqual(relation(diplomacy.relations, 2, 3), { relation: "neutral", source: "default", locked: false });
  });
});

function game(maxPlayers: number) {
  return { ...defaultGameSettings(config), maxPlayers };
}

function human(num: number, extra: Partial<Seat> = {}): Seat {
  return seat(num, "human", extra);
}

function ai(num: number, extra: Partial<Seat> = {}): Seat {
  return seat(num, "ai", extra);
}

function seat(num: number, kind: "human" | "ai", extra: Partial<Seat>): Seat {
  return {
    num,
    kind,
    ai: kind === "ai" ? { persona: personaFor("balanced") } : null,
    raceSnapshot: { name: "Race" },
    raceMeta: { name: "Race", plural: "Races", portrait: 0, sigil: 0, handicapPoints: 0, prt: "none" },
    raceSource: { kind: "new" },
    team: null,
    alliance: null,
    color: "#88aaff",
    ...extra,
  };
}

function relation(relations: ReturnType<typeof buildInitialDiplomacy>["relations"], from: number, to: number) {
  const found = relations.find((item) => item.from === from && item.to === to);
  assert.ok(found);
  return { relation: found.relation, source: found.source, locked: found.locked };
}
