import { personaFor, type PersonaPreset } from "@jason-stars/contracts";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const tests = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../config/persona-tests.json"), "utf8")) as {
  technologistTechLead: number;
  expansionistPlanetLead: number;
  minPlanets: number;
  endYear: number;
  ciRotations: number;
};
import { aggressionOf, runSoak, smallSettings, techTotal } from "./harness.js";
import { loadSoakConfig, loadSoakRules } from "./rules.js";

const ORDER: PersonaPreset[] = ["technologist", "expansionist", "militarist", "balanced"];
const rules = loadSoakRules();
const config = loadSoakConfig();
const rows: Record<PersonaPreset, { tech: number[]; planets: number[]; aggression: number[]; rejected: number }> = {
  technologist: { tech: [], planets: [], aggression: [], rejected: 0 },
  expansionist: { tech: [], planets: [], aggression: [], rejected: 0 },
  militarist: { tech: [], planets: [], aggression: [], rejected: 0 },
  balanced: { tech: [], planets: [], aggression: [], rejected: 0 },
  industrialist: { tech: [], planets: [], aggression: [], rejected: 0 },
};

for (let rotation = 0; rotation < tests.ciRotations; rotation += 1) {
  for (let copy = 0; copy < 4; copy += 1) {
    const seats = [1, 2, 3, 4].map((num) => {
      const persona = ORDER[(num - 1 + rotation) % ORDER.length] ?? "balanced";
      return { num, persona: personaFor(persona), prt: "JoAT" as const };
    });
    const result = runSoak({
      rules,
      settings: smallSettings(config, 100 + rotation * 10 + copy, 4),
      seats,
      years: tests.endYear - 2400,
    });
    for (const seat of seats) {
      const preset = seat.persona.choice as PersonaPreset;
      const row = rows[preset];
      row.tech.push(techTotal(result.state, seat.num));
      row.planets.push(result.state.planets.filter((planet) => planet.owner === seat.num).length);
      row.aggression.push(aggressionOf(result.events, seat.num, result.state));
      row.rejected += result.rejected.filter((item) => item.seat === seat.num).length;
    }
    console.log(`persona game rotation ${rotation} copy ${copy} year ${result.state.year} rejected ${result.rejected.length}`);
  }
}

const means = ORDER.map((persona) => ({
  persona,
  tech: mean(rows[persona].tech),
  planets: mean(rows[persona].planets),
  aggression: mean(rows[persona].aggression),
  techMedian: median(rows[persona].tech),
  planetsMedian: median(rows[persona].planets),
  aggressionMedian: median(rows[persona].aggression),
  rejected: rows[persona].rejected,
}));

console.log("persona\ttechMean\ttechMedian\tplanetsMean\tplanetsMedian\taggressionMean\taggressionMedian\trejected");
for (const row of means) {
  console.log(`${row.persona}\t${row.tech.toFixed(2)}\t${row.techMedian}\t${row.planets.toFixed(2)}\t${row.planetsMedian}\t${row.aggression.toFixed(2)}\t${row.aggressionMedian}\t${row.rejected}`);
}

const tech = means.find((row) => row.persona === "technologist");
const expand = means.find((row) => row.persona === "expansionist");
const war = means.find((row) => row.persona === "militarist");
const balanced = means.find((row) => row.persona === "balanced");
const failures: string[] = [];
if (!tech || !expand || !war || !balanced) failures.push("missing persona means");
else {
  if (!(tech.tech > expand.tech && tech.tech > war.tech && tech.tech > balanced.tech && tech.tech >= balanced.tech * (1 + tests.technologistTechLead))) {
    failures.push("Technologist tech rule failed");
  }
  if (!(expand.planets > tech.planets && expand.planets > war.planets && expand.planets > balanced.planets && expand.planets >= balanced.planets * (1 + tests.expansionistPlanetLead))) {
    failures.push("Expansionist planet rule failed");
  }
  if (!(war.aggression > tech.aggression && war.aggression > expand.aggression && war.aggression > balanced.aggression)) {
    failures.push("Militarist aggression rule failed");
  }
  for (const row of means) {
    if (row.planets < tests.minPlanets) failures.push(`${row.persona} has fewer than ${tests.minPlanets} planets`);
    if (row.rejected > 0) failures.push(`${row.persona} had rejected ops`);
  }
}
if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exitCode = 1;
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}
