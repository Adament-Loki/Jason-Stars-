import {
  RANDOM_EVENT_KINDS,
  type EventRate,
  type RandomEventKind,
  type RandomEventSettings,
} from "@jason-stars/contracts";

export function rateValue(table: Record<EventRate, number>, rate: EventRate): number {
  return table[rate];
}

export function eventPreset(name: "allOff" | "default" | "allHigh"): RandomEventSettings {
  const rate: EventRate = name === "allOff" ? "off" : name === "allHigh" ? "high" : "medium";
  const rates = {} as Record<RandomEventKind, EventRate>;
  for (const kind of RANDOM_EVENT_KINDS) rates[kind] = rate;
  return { schema: "randomEventSettings", schemaVersion: 1, rates };
}

export function defaultEventSettings(): RandomEventSettings {
  return eventPreset("default");
}

/**
 * Old booleans become per-kind rates.
 * randomEvents false is all Off. true is all Medium.
 * mysteryTrader false forces that kind Off after the boolean is applied.
 */
export function upgradeLegacyEventSettings(legacy: {
  randomEvents?: boolean;
  mysteryTrader?: boolean;
}): RandomEventSettings {
  const settings = eventPreset(legacy.randomEvents === true ? "default" : "allOff");
  if (legacy.mysteryTrader === false) {
    return { ...settings, rates: { ...settings.rates, mysteryTrader: "off" } };
  }
  return settings;
}
