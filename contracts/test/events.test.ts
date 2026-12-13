import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { Ajv2020 } from "ajv/dist/2020.js";
import {
  RANDOM_EVENT_KINDS,
  parseRandomEventSettings,
  parseUniverseRequest,
  type RandomEventKind,
  type RandomEventSettings,
} from "../src/index.js";

const schema = JSON.parse(
  readFileSync(new URL("../schema/events.schema.json", import.meta.url), "utf8"),
) as object;

describe("parseRandomEventSettings", () => {
  it("accepts one rate for every kind", () => {
    const parsed = parseRandomEventSettings(settings());
    assert.equal(parsed.ok, true);
    if (parsed.ok) assert.equal(parsed.value.rates.mysteryTrader, "medium");
  });

  it("rejects an unknown kind", () => {
    const body = settings();
    const rates = { ...body.rates, comet: "low" } as Record<string, string>;
    delete rates.cometStrike;
    assert.deepEqual(parseRandomEventSettings({ ...body, rates }), { ok: false, reason: "bodyInvalid" });
  });

  it("rejects an unknown rate", () => {
    const body = settings();
    assert.deepEqual(parseRandomEventSettings({ ...body, rates: { ...body.rates, wormhole: "max" } }), {
      ok: false,
      reason: "bodyInvalid",
    });
  });

  it("rejects a missing kind", () => {
    const body = settings();
    const rates = { ...body.rates } as Partial<Record<RandomEventKind, string>>;
    delete rates.mineralDiscovery;
    assert.deepEqual(parseRandomEventSettings({ ...body, rates }), { ok: false, reason: "bodyInvalid" });
  });

  it("rejects an extra key", () => {
    assert.deepEqual(parseRandomEventSettings({ ...settings(), note: "hi" }), { ok: false, reason: "bodyInvalid" });
  });

  it("rejects the wrong schema", () => {
    assert.deepEqual(parseRandomEventSettings({ ...settings(), schema: "universeRequest" }), {
      ok: false,
      reason: "bodyInvalid",
    });
  });
});

describe("universe request events", () => {
  it("omits events when the field is absent and accepts a valid block", () => {
    const plain = parseUniverseRequest({
      schema: "universeRequest",
      schemaVersion: 1,
      size: "small",
      seed: 1,
    });
    assert.equal(plain.ok, true);
    if (plain.ok) assert.equal(plain.value.events, undefined);

    const withEvents = parseUniverseRequest({
      schema: "universeRequest",
      schemaVersion: 1,
      size: "small",
      seed: 1,
      events: settings(),
    });
    assert.equal(withEvents.ok, true);
    if (withEvents.ok) assert.equal(withEvents.value.events?.rates.asteroidField, "medium");
  });

  it("rejects a bad events block", () => {
    const parsed = parseUniverseRequest({
      schema: "universeRequest",
      schemaVersion: 1,
      size: "small",
      seed: 1,
      events: { schema: "randomEventSettings", schemaVersion: 1, rates: {} },
    });
    assert.deepEqual(parsed, { ok: false, reason: "bodyInvalid" });
  });
});

describe("events schema", () => {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  const validate = ajv.compile(schema);

  it("accepts settings and rejects the same five bad documents", () => {
    assert.equal(validate(settings()), true);
    const unknownKind = settings();
    const rates = { ...unknownKind.rates, comet: "low" } as Record<string, string>;
    delete rates.cometStrike;
    assert.equal(validate({ ...unknownKind, rates }), false);
    assert.equal(validate({ ...settings(), rates: { ...settings().rates, wormhole: "max" } }), false);
    const missing = settings();
    const missingRates = { ...missing.rates } as Partial<Record<RandomEventKind, string>>;
    delete missingRates.mineralDiscovery;
    assert.equal(validate({ ...missing, rates: missingRates }), false);
    assert.equal(validate({ ...settings(), note: "hi" }), false);
    assert.equal(validate({ ...settings(), schema: "universeRequest" }), false);
  });

  it("compiles the record definitions", () => {
    const id = schemaId();
    for (const name of ["hazard", "scheduledEvent", "hazardIntel", "wormholeIntel", "battleEnvironment", "messageType"]) {
      const check = ajv.compile({ $ref: `${id}#/$defs/${name}` });
      assert.equal(typeof check, "function");
    }
    const hazard = ajv.compile({ $ref: `${id}#/$defs/hazard` });
    assert.equal(
      hazard({
        id: "hazard-1",
        kind: "ionicNebula",
        x: 10,
        y: 20,
        radius: 40,
        createdYear: 2400,
        activeFromYear: 2400,
        expiresYear: null,
      }),
      true,
    );
    assert.equal(hazard({ id: "hazard-1", kind: "ionicNebula", expiresYear: 1 }), false);
  });
});

function schemaId(): string {
  return "https://github.com/Adament-Loki/Jason-Stars-/contracts/schema/events.schema.json";
}

function settings(): RandomEventSettings {
  const rates = {} as RandomEventSettings["rates"];
  for (const kind of RANDOM_EVENT_KINDS) rates[kind] = "medium";
  return { schema: "randomEventSettings", schemaVersion: 1, rates };
}
