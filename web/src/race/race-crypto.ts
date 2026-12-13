export const RACE_KDF_ITERATIONS = 600_000;
export const DAMAGED_RACE_FILE = "This race file is damaged or was changed";
export const WRONG_RACE_PASSWORD = "Wrong password, or the file was changed";

const KDF_NAME = "PBKDF2-SHA-256";
const CIPHER_NAME = "AES-256-GCM";
const CHECK_LABEL = "race-file-v2";
const SALT_BYTES = 16;
const IV_BYTES = 12;

export type RaceFileKdf = {
  name: typeof KDF_NAME;
  iterations: number;
  salt: string;
  check: string;
};

export type RaceFileCipher = {
  name: typeof CIPHER_NAME;
  iv: string;
};

/**
 * Seal a race JSON string. `fields` become the public meta, plus kdf and cipher.
 * AAD is the canonical JSON of that meta. A new salt and IV are used every call.
 * The password is not written into the result.
 */
export async function encryptRacePayload(
  plaintext: string,
  password: string,
  fields: Readonly<Record<string, unknown>>,
): Promise<{ meta: Record<string, unknown>; payload: string }> {
  if (password.length === 0) throw new Error("Enter a password to encrypt the race file.");
  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const bits = await deriveBits(password, salt, RACE_KDF_ITERATIONS);
  const check = await passwordCheck(bits);
  const meta: Record<string, unknown> = {
    ...fields,
    kdf: {
      name: KDF_NAME,
      iterations: RACE_KDF_ITERATIONS,
      salt: bytesToBase64(new Uint8Array(salt)),
      check: bytesToBase64(new Uint8Array(check)),
    },
    cipher: {
      name: CIPHER_NAME,
      iv: bytesToBase64(new Uint8Array(iv)),
    },
  };
  const key = await importAes(bits);
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: utf8(canonicalJson(meta)) },
    key,
    utf8(plaintext),
  );
  return { meta, payload: bytesToBase64(new Uint8Array(cipher)) };
}

/**
 * Open a sealed payload. A wrong password fails the header check.
 * A changed header or ciphertext fails AES-GCM after that check succeeds.
 * The payload string is never parsed as race JSON here.
 */
export async function decryptRacePayload(meta: unknown, payload: string, password: string): Promise<string> {
  const record = readRecord(meta);
  const kdf = readRecord(record.kdf);
  const cipher = readRecord(record.cipher);
  if (record.formatVersion !== 2 || record.locked !== true) throw new Error(DAMAGED_RACE_FILE);
  if (typeof record.name !== "string" || typeof record.plural !== "string") throw new Error(DAMAGED_RACE_FILE);
  if (typeof record.portrait !== "number" || typeof record.sigil !== "number") throw new Error(DAMAGED_RACE_FILE);
  if (typeof record.handicapPoints !== "number") throw new Error(DAMAGED_RACE_FILE);
  if (kdf.name !== KDF_NAME || kdf.iterations !== RACE_KDF_ITERATIONS) throw new Error(DAMAGED_RACE_FILE);
  if (cipher.name !== CIPHER_NAME) throw new Error(DAMAGED_RACE_FILE);
  if (typeof kdf.salt !== "string" || typeof kdf.check !== "string" || typeof cipher.iv !== "string") {
    throw new Error(DAMAGED_RACE_FILE);
  }
  if (typeof payload !== "string" || payload.length === 0) throw new Error(DAMAGED_RACE_FILE);
  if (password.length === 0) throw new Error(WRONG_RACE_PASSWORD);

  let bits: ArrayBuffer;
  let check: ArrayBuffer;
  let salt: ArrayBuffer;
  let iv: ArrayBuffer;
  let body: ArrayBuffer;
  try {
    salt = base64ToBytes(kdf.salt);
    check = base64ToBytes(kdf.check);
    iv = base64ToBytes(cipher.iv);
    body = base64ToBytes(payload);
    bits = await deriveBits(password, salt, RACE_KDF_ITERATIONS);
  } catch (error) {
    if (error instanceof Error && error.message === WRONG_RACE_PASSWORD) throw error;
    throw new Error(DAMAGED_RACE_FILE);
  }
  const actual = await passwordCheck(bits);
  if (!sameBytes(new Uint8Array(check), new Uint8Array(actual))) throw new Error(WRONG_RACE_PASSWORD);
  try {
    const key = await importAes(bits);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: utf8(canonicalJson(record)) },
      key,
      body,
    );
    return new TextDecoder().decode(plain);
  } catch (error) {
    if (error instanceof Error && error.message === DAMAGED_RACE_FILE) throw error;
    throw new Error(DAMAGED_RACE_FILE);
  }
}

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(",")}}`;
}

function readRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(DAMAGED_RACE_FILE);
  return value as Record<string, unknown>;
}

function randomBytes(length: number): ArrayBuffer {
  return copyBytes(crypto.getRandomValues(new Uint8Array(length)));
}

async function deriveBits(password: string, salt: ArrayBuffer, iterations: number): Promise<ArrayBuffer> {
  const material = await crypto.subtle.importKey("raw", utf8(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, material, 256);
  return copyBytes(new Uint8Array(bits));
}

async function passwordCheck(bits: ArrayBuffer): Promise<ArrayBuffer> {
  const key = await crypto.subtle.importKey("raw", bits, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signed = await crypto.subtle.sign("HMAC", key, utf8(CHECK_LABEL));
  return copyBytes(new Uint8Array(signed));
}

async function importAes(bits: ArrayBuffer): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", bits, "AES-GCM", false, ["encrypt", "decrypt"]);
}

function utf8(value: string): ArrayBuffer {
  return copyBytes(new TextEncoder().encode(value));
}

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) diff |= (left[index] ?? 0) ^ (right[index] ?? 0);
  return diff === 0;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function copyBytes(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}

function base64ToBytes(value: string): ArrayBuffer {
  const binary = atob(value);
  const copy = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(copy);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return copy;
}
