import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { decryptRaceFile, encryptRaceFile, isEncryptedRaceFile } from "../src/race/race-crypto.ts";

const sample = JSON.stringify({ name: "New race", note: "ignored by the loader" });

describe("race file encryption", () => {
  it("round-trips a race file and hides the plaintext", async () => {
    const encoded = await encryptRaceFile(sample, "correct horse");
    const parsed: unknown = JSON.parse(encoded);
    assert.equal(isEncryptedRaceFile(parsed), true);
    assert.equal(encoded.includes("New race"), false);
    assert.equal(await decryptRaceFile(parsed as never, "correct horse"), sample);
  });

  it("rejects a wrong or missing password", async () => {
    const encoded = await encryptRaceFile(sample, "correct horse");
    const parsed = JSON.parse(encoded) as never;
    await assert.rejects(() => decryptRaceFile(parsed, "nope"), /Wrong password or damaged race file/);
    await assert.rejects(() => decryptRaceFile(parsed, "  "), /Enter the race file password/);
    await assert.rejects(() => encryptRaceFile(sample, " "), /Enter a password/);
  });

  it("does not treat a plain race file as encrypted", () => {
    assert.equal(isEncryptedRaceFile({ name: "New race", encrypted: false }), false);
    assert.equal(isEncryptedRaceFile({ name: "New race" }), false);
  });
});
