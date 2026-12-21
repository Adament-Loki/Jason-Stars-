import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PERSONA_AXES, personaFor } from "@jason-stars/contracts";
import { buildPlan, personaFromName, resolveRandomPreset, resolveSeatPersona } from "../src/index.js";

describe("personas", () => {
  it("resolves all five names case-insensitively", () => {
    assert.equal(personaFromName("expansionist").name, "Expansionist");
    assert.equal(personaFromName("MILITARIST").name, "Militarist");
    assert.equal(personaFromName("Balanced").name, "Balanced");
    assert.equal(personaFromName("technologist").name, "Technologist");
    assert.equal(personaFromName("industrialist").name, "Industrialist");
  });

  it("keeps the stars-ai weight tables", () => {
    const expansionist = personaFromName("expansionist");
    assert.equal(expansionist.objective.expand, 1.55);
    assert.equal(expansionist.research.propulsion, 1.6);
    assert.equal(expansionist.minHab, 30);
    const militarist = personaFromName("militarist");
    assert.equal(militarist.objective.attack, 1.7);
    assert.equal(militarist.research.weapons, 1.7);
    const tech = personaFromName("technologist");
    assert.equal(tech.objective.research, 1.75);
    assert.equal(tech.planet.research, 1.65);
    const industry = personaFromName("industrialist");
    assert.ok((industry.objective.develop ?? 0) > (industry.objective.attack ?? 0));
    assert.ok((industry.planet.factories ?? 0) > (industry.planet.ships ?? 0));
  });

  it("reproduces a pole persona from custom axes", () => {
    const custom = buildPlan({
      choice: "custom",
      axes: { ...PERSONA_AXES.technologist },
    }, 1, 1);
    const pole = personaFromName("technologist");
    assert.ok(Math.abs((custom.objective.research ?? 0) - (pole.objective.research ?? 0)) < 0.001);
    const balanced = buildPlan({ choice: "custom", axes: { ...PERSONA_AXES.balanced } }, 1, 1);
    assert.ok(Math.abs((balanced.objective.expand ?? 0) - 1) < 0.001);
  });

  it("resolves Random the same way for the same seed", () => {
    assert.equal(resolveRandomPreset(7, 2), resolveRandomPreset(7, 2));
    const first = resolveSeatPersona(personaFor("random"), 11, 3);
    const second = resolveSeatPersona(personaFor("random"), 11, 3);
    assert.equal(first.resolvedPreset, second.resolvedPreset);
    assert.ok(first.resolvedPreset);
  });

  it("lets an explicit goal override a persona", () => {
    const base = buildPlan(personaFor("industrialist"), 1, 1);
    const goal = buildPlan(personaFor("industrialist"), 1, 1, [{ kind: "ownPlanets", planets: 8, priority: 2 }]);
    assert.ok((goal.objective.expand ?? 0) > (base.objective.expand ?? 0));
    assert.ok((goal.mission.colonize ?? 0) > (base.mission.colonize ?? 0));
    const tech = buildPlan(personaFor("expansionist"), 1, 1, [{ kind: "reachTech", field: "electronics", level: 10, priority: 2 }]);
    assert.ok((tech.research.electronics ?? 0) > (personaFromName("expansionist").research.electronics ?? 0));
  });
});
