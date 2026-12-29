import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defaultRace, raceFromJson, racePublicSummary, raceToJson } from "@jason-stars/engine/race";
import {
  DAMAGED_RACE_FILE,
  HANDICAP_RECOMPUTED,
  classifyRaceFile,
  isLockedRaceFile,
  lockRaceFile,
  openRaceDocument,
  unlockRaceFile,
  writeUnlockedRaceFile,
} from "../src/race/race-file.ts";

describe("locked race files", () => {
  it("stores a public header and a ciphertext body", async () => {
    const race = defaultRace("JoAT");
    race.name = "Cipher race";
    race.portrait = 4;
    race.icon = 1;
    race.sigil = null;
    const file = await lockRaceFile(race, "correct horse");
    const encoded = JSON.stringify(file);
    assert.equal(file.schema, "raceFile");
    assert.equal(file.meta.formatVersion, 2);
    assert.equal(file.meta.locked, true);
    assert.equal(file.meta.name, "Cipher race");
    assert.equal(file.meta.portrait, 4);
    assert.equal(file.meta.sigil, 4);
    assert.equal(file.meta.handicapPoints, 300);
    assert.equal(file.meta.kdf.iterations, 600_000);
    assert.equal(encoded.includes("correct horse"), false);
    assert.equal(encoded.includes("AdvancedMinefields"), false);
    assert.equal(isLockedRaceFile(file), true);
    assert.equal(classifyRaceFile(file), "locked");
    assert.throws(() => JSON.parse(file.payload));

    const plain = JSON.parse(await unlockRaceFile(file, "correct horse")) as {
      icon: number;
      portrait: number;
      sigil: number | null;
      name: string;
    };
    assert.equal(plain.name, "Cipher race");
    assert.equal(plain.icon, plain.portrait);
    assert.equal(plain.portrait, 4);
    assert.equal(plain.sigil, null);
    assert.equal(raceFromJson(plain).sigil, null);
  });

  it("keeps an overridden sigil in the body and the resolved index in the header", async () => {
    const race = defaultRace("JoAT");
    race.portrait = 2;
    race.icon = 2;
    race.sigil = 7;
    const file = await lockRaceFile(race, "correct horse");
    assert.equal(file.meta.sigil, 7);
    assert.equal(file.meta.portrait, 2);
    const plain = JSON.parse(await unlockRaceFile(file, "correct horse")) as { icon: number; sigil: number };
    assert.equal(plain.icon, 2);
    assert.equal(plain.sigil, 7);
  });

  it("does not treat a plain race or a broken envelope as a locked file", () => {
    const plain = { name: "New race", icon: 4 };
    assert.equal(isLockedRaceFile(plain), false);
    assert.equal(classifyRaceFile(plain), "plain");
    assert.equal(classifyRaceFile({ schema: "raceFile", meta: { locked: false }, payload: "aa" }), "damaged");
    assert.equal(classifyRaceFile({ meta: { locked: true }, payload: "aa" }), "damaged");
    assert.equal(DAMAGED_RACE_FILE, "This race file is damaged or was changed");
  });

  it("writes an unlocked header, ignores a tampered total, and loads an old file", () => {
    const race = defaultRace("WM");
    race.tech[1] = 0;
    const file = writeUnlockedRaceFile(race);
    assert.equal(file.schema, "raceFile");
    assert.equal(file.meta.locked, false);
    assert.equal(file.meta.formatVersion, 2);
    assert.equal(file.meta.handicapPoints, 3450);
    assert.equal(file.meta.sigil, 20);
    assert.equal(file.race.handicap_use, "SurfaceMinerals");
    assert.equal(file.race.tech[1], 0);
    const opened = openRaceDocument(file);
    assert.equal(opened.notice, null);
    assert.deepEqual(raceToJson(opened.race), raceToJson(race));

    file.meta.handicapPoints = 50;
    const tampered = openRaceDocument(file);
    assert.equal(tampered.notice, HANDICAP_RECOMPUTED);
    assert.equal(racePublicSummary(tampered.race).handicapPoints, 3450);

    const old = raceToJson(defaultRace("JoAT"));
    assert.equal(classifyRaceFile(old), "plain");
    const loaded = openRaceDocument(old);
    assert.equal(loaded.notice, null);
    assert.equal(racePublicSummary(loaded.race).handicapPoints, 300);
  });

  it("rejects a locked header whose handicap points were changed", async () => {
    const race = defaultRace("HE");
    const file = await lockRaceFile(race, "correct horse");
    assert.equal(file.meta.handicapPoints, 1200);
    assert.equal(file.meta.locked, true);
    const header = JSON.parse(JSON.stringify(file.meta)) as { handicapPoints: number };
    header.handicapPoints = 50;
    await assert.rejects(
      () => unlockRaceFile({ ...file, meta: header as typeof file.meta }, "correct horse"),
      (error: unknown) => error instanceof Error && error.message === DAMAGED_RACE_FILE,
    );
  });
});
