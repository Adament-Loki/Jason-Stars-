import {
  SEED_MAX,
  type ErrorDocument,
  type SizeName,
  type Universe,
  type UniverseCatalog,
  type RandomEventSettings,
  type UniverseRequest,
  type UniverseSnapshot,
} from "@jason-stars/contracts";

export class ApiError extends Error {
  readonly reason: string | undefined;

  constructor(message: string, reason?: string) {
    super(message);
    this.name = "ApiError";
    this.reason = reason;
  }
}

export async function fetchCatalog(): Promise<UniverseCatalog> {
  return readOk(await fetch("/api/sizes"));
}

export async function fetchUniverse(): Promise<Universe | null> {
  const snapshot = await readOk<UniverseSnapshot>(await fetch("/api/universe"));
  if (snapshot.schema !== "universeSnapshot" || !("universe" in snapshot)) {
    throw new ApiError("The server returned an unexpected document.");
  }
  return snapshot.universe;
}

export async function generateUniverse(
  size: SizeName,
  seed: number,
  players: number,
  events?: RandomEventSettings,
): Promise<Universe> {
  const body: UniverseRequest = {
    schema: "universeRequest",
    schemaVersion: 1,
    size,
    seed,
    players,
    ...(events === undefined ? {} : { events }),
  };
  const response = await fetch("/api/universe", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return readOk(response);
}

export function parseSeed(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value > SEED_MAX) return null;
  return value;
}

async function readOk<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let reason: string | undefined;
    try {
      const document = (await response.json()) as ErrorDocument;
      reason = document.reason;
    } catch {
      reason = undefined;
    }
    throw new ApiError(messageFor(reason, response.status), reason);
  }
  return (await response.json()) as T;
}

function messageFor(reason: string | undefined, status: number): string {
  switch (reason) {
    case "bodyInvalid":
      return "The server did not understand that request.";
    case "sizeUnknown":
      return "Choose a small, medium, large, or huge universe.";
    case "seedInvalid":
      return "The seed must be a whole number from 0 to 4294967295.";
    case "playersInvalid":
      return "Choose a player count from 1 up to this map's homeworld cap.";
    case "generationFailed":
      return "The server failed while generating the universe.";
    default:
      return `The server returned status ${status}.`;
  }
}
