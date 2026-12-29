export const EVENT_RATES = ["off", "low", "medium", "high"] as const;
export type EventRate = (typeof EVENT_RATES)[number];

/** Fixed order. Also the draw order inside turn step 20. */
export const RANDOM_EVENT_KINDS = [
  "asteroidField",
  "ionicNebula",
  "methaneCloud",
  "wormhole",
  "asteroidCollision",
  "mysteryTrader",
  "artifactDiscovery",
  "mineralDiscovery",
  "cometStrike",
  "planetaryChange",
] as const;

export type RandomEventKind = (typeof RANDOM_EVENT_KINDS)[number];

export type RandomEventSettings = {
  schema: "randomEventSettings";
  schemaVersion: 1;
  rates: Record<RandomEventKind, EventRate>;
};

export type HazardKind = "asteroidField" | "ionicNebula" | "methaneCloud";

export type Hazard = {
  id: string;
  kind: HazardKind;
  x: number;
  y: number;
  radius: number;
  createdYear: number;
  activeFromYear: number;
  expiresYear: number | null;
};

export const WORMHOLE_STABILITIES = [
  "rockSolid",
  "stable",
  "mostlyStable",
  "average",
  "slightlyVolatile",
  "volatile",
  "extremelyVolatile",
] as const;

export type WormholeStability = (typeof WORMHOLE_STABILITIES)[number];

export type WormholePair = {
  id: string;
  a: { x: number; y: number };
  b: { x: number; y: number };
  stability: WormholeStability;
  yearsAtPosition: number;
};

export type ScheduledEvent = {
  id: string;
  kind: "asteroidCollision";
  planetId: string;
  scheduledYear: number;
  impactYear: number;
};

export type HazardIntel = {
  id: string;
  kind: HazardKind;
  x: number;
  y: number;
  radius: number;
  firstSeenYear: number;
  lastSeenYear: number;
  stale: boolean;
};

export type WormholeIntel = {
  id: string;
  mouths: { end: "a" | "b"; x: number; y: number; seenYear: number }[];
  linked: boolean;
};

export type BattleEnvironment = {
  hazards: { id: string; kind: HazardKind }[];
  shieldFactor: number;
  torpedoesDisabled: boolean;
};

/**
 * Turn-report event names. Mystery Trader names between the two ends are
 * filled in when that spec section is in the repo.
 */
export const RANDOM_EVENT_MESSAGE_TYPES = [
  "hazardDetected",
  "hazardGone",
  "hazardDamage",
  "hazardEntered",
  "wormholeDetected",
  "wormholeCollapsed",
  "asteroidWarning",
  "asteroidImpact",
  "mineralDiscovery",
  "artifactFound",
  "cometStrike",
  "planetaryChange",
  "mtSpawned",
  "mtCourseChanged",
  "mtAnotherPass",
  "mtLeft",
  "mtMet",
  "mtMetNoReward",
  "mtAlreadyRewarded",
] as const;

export type RandomEventMessageType = (typeof RANDOM_EVENT_MESSAGE_TYPES)[number];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isEventRate(value: unknown): value is EventRate {
  return typeof value === "string" && (EVENT_RATES as readonly string[]).includes(value);
}

/** Strict parse. Unknown keys, kinds, or rates are rejected. Every kind is required. */
export function parseRandomEventSettings(
  input: unknown,
): { ok: true; value: RandomEventSettings } | { ok: false; reason: "bodyInvalid" } {
  if (!isRecord(input)) return { ok: false, reason: "bodyInvalid" };
  const allowed = new Set(["schema", "schemaVersion", "rates"]);
  for (const key of Object.keys(input)) {
    if (!allowed.has(key)) return { ok: false, reason: "bodyInvalid" };
  }
  if (input.schema !== "randomEventSettings" || input.schemaVersion !== 1) {
    return { ok: false, reason: "bodyInvalid" };
  }
  if (!isRecord(input.rates)) return { ok: false, reason: "bodyInvalid" };
  if (Object.keys(input.rates).length !== RANDOM_EVENT_KINDS.length) {
    return { ok: false, reason: "bodyInvalid" };
  }
  const rates = {} as Record<RandomEventKind, EventRate>;
  for (const kind of RANDOM_EVENT_KINDS) {
    const rate = input.rates[kind];
    if (!isEventRate(rate)) return { ok: false, reason: "bodyInvalid" };
    rates[kind] = rate;
  }
  return {
    ok: true,
    value: { schema: "randomEventSettings", schemaVersion: 1, rates },
  };
}
