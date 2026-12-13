import { raceFromJson, racePublicSummary, raceToJson, type Race, type RaceJson } from "@jason-stars/engine/race";
import {
  DAMAGED_RACE_FILE,
  decryptRacePayload,
  encryptRacePayload,
  type RaceFileCipher,
  type RaceFileKdf,
} from "./race-crypto";

export { DAMAGED_RACE_FILE, WRONG_RACE_PASSWORD } from "./race-crypto";

export const HANDICAP_RECOMPUTED = "handicap points did not match; recomputed";

export type PublicRaceMeta = {
  formatVersion: 2;
  name: string;
  plural: string;
  portrait: number;
  sigil: number;
  handicapPoints: number;
  locked: boolean;
};

export type RaceFileMeta = PublicRaceMeta & {
  locked: true;
  kdf: RaceFileKdf;
  cipher: RaceFileCipher;
};

export type LockedRaceFile = {
  schema: "raceFile";
  meta: RaceFileMeta;
  payload: string;
};

export type UnlockedRaceFile = {
  schema: "raceFile";
  meta: PublicRaceMeta & { locked: false };
  race: RaceJson;
};

/** A locked envelope. An unlocked header and a race with no meta are not locked. */
export function isLockedRaceFile(value: unknown): value is LockedRaceFile {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (record.schema !== "raceFile" || typeof record.payload !== "string") return false;
  const meta = record.meta;
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) return false;
  return (meta as { locked?: unknown }).locked === true;
}

export function isUnlockedRaceFile(value: unknown): value is UnlockedRaceFile {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (record.schema !== "raceFile") return false;
  const meta = record.meta;
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) return false;
  if ((meta as { locked?: unknown }).locked !== false) return false;
  const race = record.race;
  return Boolean(race) && typeof race === "object" && !Array.isArray(race);
}

/**
 * Plain race JSON loads as a race. An unlocked file has a public header and a race body.
 * An envelope that is neither locked nor unlocked is damaged.
 */
export function classifyRaceFile(value: unknown): "locked" | "unlocked" | "plain" | "damaged" {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "plain";
  const record = value as Record<string, unknown>;
  const envelope = record.schema === "raceFile" || ("meta" in record && ("payload" in record || "race" in record));
  if (!envelope) return "plain";
  if (isLockedRaceFile(value)) return "locked";
  if (isUnlockedRaceFile(value)) return "unlocked";
  return "damaged";
}

function publicMeta(race: Race, locked: boolean): PublicRaceMeta {
  const summary = racePublicSummary(race);
  return {
    formatVersion: 2,
    name: summary.name,
    plural: summary.plural,
    portrait: summary.portrait,
    sigil: summary.sigil,
    handicapPoints: summary.handicapPoints,
    locked,
  };
}

/** Unlocked save. The header carries the recomputed leftover points. */
export function writeUnlockedRaceFile(race: Race): UnlockedRaceFile {
  return {
    schema: "raceFile",
    meta: { ...publicMeta(race, false), locked: false },
    race: raceToJson(race),
  };
}

/**
 * Load a plain race or an unlocked header file.
 * The stored handicapPoints is ignored. A header that disagrees is marked.
 */
export function openRaceDocument(value: unknown): { race: Race; notice: string | null } {
  const kind = classifyRaceFile(value);
  if (kind === "locked" || kind === "damaged") throw new Error(DAMAGED_RACE_FILE);
  if (kind === "plain") return { race: raceFromJson(value), notice: null };
  const file = value as UnlockedRaceFile;
  const race = raceFromJson(file.race);
  const stored = file.meta.handicapPoints;
  const notice = typeof stored === "number" && stored !== racePublicSummary(race).handicapPoints ? HANDICAP_RECOMPUTED : null;
  return { race, notice };
}

/** Encrypt the race. The public header uses the recomputed leftover points. */
export async function lockRaceFile(race: Race, password: string): Promise<LockedRaceFile> {
  const body = JSON.stringify(raceToJson(race));
  const sealed = await encryptRacePayload(body, password, publicMeta(race, true));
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
