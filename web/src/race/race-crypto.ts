const ITERATIONS = 100_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const KDF = "PBKDF2-SHA-256";

export type EncryptedRaceFile = {
  encrypted: true;
  v: 1;
  kdf: typeof KDF;
  iterations: number;
  salt: string;
  iv: string;
  data: string;
};

export async function encryptRaceFile(plaintext: string, password: string): Promise<string> {
  const secret = password.trim();
  if (!secret) throw new Error("Enter a password to encrypt the race file.");
  const salt = copyBytes(crypto.getRandomValues(new Uint8Array(SALT_BYTES)));
  const iv = copyBytes(crypto.getRandomValues(new Uint8Array(IV_BYTES)));
  const key = await deriveKey(secret, salt, ITERATIONS);
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plaintext));
  const envelope: EncryptedRaceFile = {
    encrypted: true,
    v: 1,
    kdf: KDF,
    iterations: ITERATIONS,
    salt: bytesToBase64(new Uint8Array(salt)),
    iv: bytesToBase64(new Uint8Array(iv)),
    data: bytesToBase64(new Uint8Array(cipher)),
  };
  return JSON.stringify(envelope, null, 2);
}

export async function decryptRaceFile(file: EncryptedRaceFile, password: string): Promise<string> {
  const secret = password.trim();
  if (!secret) throw new Error("Enter the race file password, then open the file again.");
  if (file.v !== 1 || file.kdf !== KDF || file.iterations !== ITERATIONS) {
    throw new Error("This race file uses an unsupported encryption version.");
  }
  try {
    const key = await deriveKey(secret, base64ToBytes(file.salt), file.iterations);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64ToBytes(file.iv) },
      key,
      base64ToBytes(file.data),
    );
    return new TextDecoder().decode(plain);
  } catch (error) {
    if (error instanceof Error && error.message === "This race file uses an unsupported encryption version.") throw error;
    throw new Error("Wrong password or damaged race file.");
  }
}

export function isEncryptedRaceFile(value: unknown): value is EncryptedRaceFile {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    record.encrypted === true &&
    record.v === 1 &&
    record.kdf === KDF &&
    record.iterations === ITERATIONS &&
    typeof record.salt === "string" &&
    typeof record.iv === "string" &&
    typeof record.data === "string"
  );
}

async function deriveKey(password: string, salt: ArrayBuffer, iterations: number): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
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
