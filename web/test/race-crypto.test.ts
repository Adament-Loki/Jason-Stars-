import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DAMAGED_RACE_FILE,
  RACE_KDF_ITERATIONS,
  WRONG_RACE_PASSWORD,
  canonicalJson,
  decryptRacePayload,
  encryptRacePayload,
} from "../src/race/race-crypto.ts";

const fields = {
  formatVersion: 2,
  name: "Cipher race",
  plural: "Cipher races",
  portrait: 4,
  sigil: 4,
  handicapPoints: 50,
  locked: true,
};

describe("race file crypto", () => {
  it("uses PBKDF2-SHA-256, 600000 iterations, and a fresh salt and IV", async () => {
    const first = await encryptRacePayload('{"name":"Cipher race"}', "correct horse", fields);
    const second = await encryptRacePayload('{"name":"Cipher race"}', "correct horse", fields);
    const kdf = first.meta.kdf as { name: string; iterations: number; salt: string };
    const cipher = first.meta.cipher as { name: string; iv: string };
    const other = second.meta.kdf as { salt: string };
    const otherIv = second.meta.cipher as { iv: string };
    assert.equal(RACE_KDF_ITERATIONS, 600_000);
    assert.equal(kdf.name, "PBKDF2-SHA-256");
    assert.equal(kdf.iterations, 600_000);
    assert.equal(cipher.name, "AES-256-GCM");
    assert.notEqual(kdf.salt, other.salt);
    assert.notEqual(cipher.iv, otherIv.iv);
    assert.equal(JSON.stringify(first).includes("correct horse"), false);
    assert.equal(canonicalJson({ b: 1, a: 2 }), canonicalJson({ a: 2, b: 1 }));
  });

  it("round-trips and refuses a wrong password, a changed header, and a changed ciphertext", async () => {
    const plaintext = JSON.stringify({ name: "Cipher race", prt: "JoAT", note: "body only" });
    const sealed = await encryptRacePayload(plaintext, "correct horse", fields);
    assert.equal(JSON.stringify(sealed).includes("body only"), false);
    assert.equal(JSON.stringify(sealed).includes('"prt"'), false);
    assert.equal(await decryptRacePayload(sealed.meta, sealed.payload, "correct horse"), plaintext);
    await assert.rejects(
      () => decryptRacePayload(sealed.meta, sealed.payload, "nope"),
      (error: unknown) => error instanceof Error && error.message === WRONG_RACE_PASSWORD,
    );
    await assert.rejects(
      () => decryptRacePayload(sealed.meta, sealed.payload, ""),
      (error: unknown) => error instanceof Error && error.message === WRONG_RACE_PASSWORD,
    );

    const header = JSON.parse(JSON.stringify(sealed.meta)) as { name: string };
    header.name = "Changed";
    await assert.rejects(
      () => decryptRacePayload(header, sealed.payload, "correct horse"),
      (error: unknown) => error instanceof Error && error.message === DAMAGED_RACE_FILE,
    );

    const flipped = Buffer.from(sealed.payload, "base64");
    const first = flipped[0] ?? 0;
    flipped[0] = first ^ 0xff;
    await assert.rejects(
      () => decryptRacePayload(sealed.meta, flipped.toString("base64"), "correct horse"),
      (error: unknown) => error instanceof Error && error.message === DAMAGED_RACE_FILE,
    );
  });
});
