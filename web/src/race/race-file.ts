import { raceSigilIndex, raceToJson, type Race } from "@jason-stars/engine/race";
import {
  DAMAGED_RACE_FILE,
  decryptRacePayload,
  encryptRacePayload,
  type RaceFileCipher,
  type RaceFileKdf,
} from "./race-crypto";

export { DAMAGED_RACE_FILE, WRONG_RACE_PASSWORD } from "./race-crypto";

export type RaceFileMeta = {
  formatVersion: 2;
  name: string;
  plural: string;
  portrait: number;
  sigil: number;
  handicapPoints: number;
  locked: true;
  kdf: RaceFileKdf;
  cipher: RaceFileCipher;
};

export type LockedRaceFile = {
  schema: "raceFile";
  meta: RaceFileMeta;
  payload: string;
};

/** A locked envelope. Plain race JSON, which has no meta, is not locked. */
export function isLockedRaceFile(value: unknown): value is LockedRaceFile {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (record.schema !== "raceFile" || typeof record.payload !== "string") return false;
  const meta = record.meta;
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) return false;
  return (meta as { locked?: unknown }).locked === true;
}

/**
 * Plain race JSON loads as a race. An envelope that is not a locked race file is damaged.
 */
export function classifyRaceFile(value: unknown): "locked" | "plain" | "damaged" {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "plain";
  const record = value as Record<string, unknown>;
  const envelope = "schema" in record || ("meta" in record && "payload" in record);
  if (!envelope) return "plain";
  return isLockedRaceFile(value) ? "locked" : "damaged";
}

/** Encrypt the race. The public sigil is the resolved index, never null. */
export async function lockRaceFile(race: Race, password: string, handicapPoints: number): Promise<LockedRaceFile> {
  const body = JSON.stringify(raceToJson(race));
  const sealed = await encryptRacePayload(body, password, {
    formatVersion: 2,
    name: race.name,
    plural: race.plural,
    portrait: race.portrait,
    sigil: raceSigilIndex(race.sigil, race.portrait),
    handicapPoints,
    locked: true,
  });
  return {
    schema: "raceFile",
    meta: sealed.meta as RaceFileMeta,
    payload: sealed.payload,
  };
}

/** Decrypt the race JSON text. Does not parse the payload as a race. */
export async function unlockRaceFile(file: LockedRaceFile, password: string): Promise<string> {
  if (!isLockedRaceFile(file)) throw new Error(DAMAGED_RACE_FILE);
  return decryptRacePayload(file.meta, file.payload, password);
}
