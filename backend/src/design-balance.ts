import { readFileSync } from "node:fs";
import { fromShipDesignFile } from "@jason-stars/engine/battle";
import { NEUTRAL_MODIFIERS, computeDesignSpec, deriveMetrics, validateDesignFull } from "@jason-stars/engine/design";
import { defaultTechRoot, openTechLibrary } from "./tech-library.js";

const file = process.argv[2];
if (!file) {
  process.stderr.write("Usage: npm run design:balance -- <design-file.json>\n");
  process.exit(1);
}
const parsed = fromShipDesignFile(JSON.parse(readFileSync(file, "utf8")));
if (!parsed.ok) {
  process.stderr.write(`${parsed.message}\n`);
  process.exit(1);
}
const tech = openTechLibrary(defaultTechRoot(), { watch: false, cache: true });
const registry = tech.state().registry;
const config = registry?.designConfig;
if (!registry || !config) {
  process.stderr.write("The tech library is not ready.\n");
  process.exit(1);
}
const ctx = {
  techLevels: { energy: 42, weapons: 42, propulsion: 42, construction: 42, electronics: 42, biotechnology: 42, miniaturization: 42, planetary: 42 },
  prt: "JoAT",
  lrts: [],
  ownedMtParts: [],
  ignoreTech: true,
  unlockHulls: true,
  ignoreTraits: true,
  raceModifiers: { ...NEUTRAL_MODIFIERS },
};
const messages = validateDesignFull(parsed.design, registry, ctx, config);
const errors = messages.filter((message) => message.level === "error");
if (errors.length > 0) {
  process.stderr.write(`${errors.map((message) => message.message).join("\n")}\n`);
  process.exit(1);
}
const spec = computeDesignSpec(parsed.design, registry, ctx, config);
const metrics = deriveMetrics(spec, config.sandbox.mineralWeights, config.sandbox.fleetBudgetDefault);
process.stdout.write(`${JSON.stringify({ name: parsed.design.name, hullId: parsed.design.hullId, spec, metrics }, null, 2)}\n`);
