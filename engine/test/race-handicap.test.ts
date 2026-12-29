import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { balance, defaultRace, handicap, racePublicSummary, raceToJson, validate } from "../src/race/index.js";

describe("public handicap points", () => {
  it("reports the uncapped leftover and still caps what those points buy", () => {
    const joat = defaultRace("JoAT");
    assert.equal(balance(joat), 300);
    assert.equal(racePublicSummary(joat).handicapPoints, 300);
    assert.equal(handicap(joat).points, 50);

    const he = defaultRace("HE");
    assert.equal(racePublicSummary(he).handicapPoints, 1200);

    const wm = defaultRace("WM");
    wm.tech[1] = 0;
    const summary = racePublicSummary(wm);
    assert.equal(summary.handicapPoints, 3450);
    assert.equal(summary.name, "New race");
    assert.equal(summary.plural, "New races");
    assert.equal(summary.prt, "WM");
    assert.equal(summary.portrait, 20);
    assert.equal(summary.sigil, 20);
    assert.equal(handicap(wm).points, 50);
    assert.deepEqual(validate(wm), []);
  });

  it("follows an overridden sigil and reports zero when the race is overspent", () => {
    const race = defaultRace("JoAT");
    race.portrait = 4;
    race.sigil = 26;
    const summary = racePublicSummary(race);
    assert.equal(summary.portrait, 4);
    assert.equal(summary.sigil, 26);
    race.tech = [6, 6, 6, 6, 6, 6];
    assert.ok(balance(race) < 0);
    assert.equal(racePublicSummary(race).handicapPoints, 0);
    assert.equal(validate(race).includes("balance below 0"), true);
    assert.equal("handicapPoints" in raceToJson(race), false);
  });
});
