import { personaFor, type PersonaPreset } from "@jason-stars/contracts";
import { percentile, replaySoak, runSoak, smallSettings } from "./harness.js";
import { loadSoakConfig, loadSoakRules } from "./rules.js";

const rules = loadSoakRules();
const config = loadSoakConfig();
const years = Number(process.env.NIGHTLY_YEARS ?? 150);
const hugeYears = Number(process.env.NIGHTLY_HUGE_YEARS ?? 60);
const rotations = Number(process.env.NIGHTLY_ROTATIONS ?? 4);
const prts = ["HE", "AR", "JoAT", "IL", "WM"] as const;
const personas: PersonaPreset[] = ["balanced", "expansionist", "industrialist", "technologist", "militarist"];

const medium = runSoak({
  rules,
  settings: { ...smallSettings(config, 11, 8), size: "medium", name: "Nightly medium" },
  seats: Array.from({ length: 8 }, (_, index) => ({
    num: index + 1,
    persona: personaFor(personas[index % personas.length] ?? "balanced"),
    prt: prts[index % prts.length] ?? "JoAT",
  })),
  years,
});
assertClean("medium", medium);

const huge = runSoak({
  rules,
  settings: { ...smallSettings(config, 12, 30), size: "huge", name: "Nightly huge" },
  seats: Array.from({ length: 30 }, (_, index) => ({
    num: index + 1,
    persona: personaFor(personas[index % personas.length] ?? "balanced"),
    prt: prts[index % prts.length] ?? "JoAT",
  })),
  years: hugeYears,
});
assertClean("huge", huge);

const order: PersonaPreset[] = ["technologist", "expansionist", "militarist", "balanced"];
for (let rotation = 0; rotation < rotations; rotation += 1) {
  for (let copy = 0; copy < 4; copy += 1) {
    const seats = [1, 2, 3, 4].map((num) => ({
      num,
      persona: personaFor(order[(num - 1 + rotation) % order.length] ?? "balanced"),
      prt: "JoAT" as const,
    }));
    const result = runSoak({
      rules,
      settings: smallSettings(config, 200 + rotation * 10 + copy, 4),
      seats,
      years: 50,
    });
    if (result.rejected.length > 0) throw new Error(`persona nightly rejected ${result.rejected.length}`);
  }
}

console.log(`soak:nightly ok; medium p95 ${percentile(medium.genMs, 95)} ms; huge p95 ${percentile(huge.genMs, 95)} ms; persona games ${rotations * 4}`);

function assertClean(label: string, result: ReturnType<typeof runSoak>): void {
  if (result.rejected.length > 0) throw new Error(`${label} rejected ${result.rejected.length}: ${result.rejected[0]?.message ?? ""}`);
  const replayed = replaySoak(rules, result.opening, result.ordersByYear);
  if (JSON.stringify(replayed) !== JSON.stringify(result.state)) throw new Error(`${label} replay mismatch`);
}
