import { personaFor } from "@jason-stars/contracts";
import { percentile, replaySoak, runSoak, smallSettings } from "./harness.js";
import { loadSoakConfig, loadSoakRules } from "./rules.js";

const rules = loadSoakRules();
const config = loadSoakConfig();
const started = Date.now();
const result = runSoak({
  rules,
  settings: smallSettings(config, 40, 2),
  seats: [
    { num: 1, persona: personaFor("balanced"), prt: "JoAT" },
    { num: 2, persona: personaFor("balanced"), prt: "HE" },
  ],
  years: 40,
});

if (result.rejected.length > 0) {
  console.error(result.rejected.slice(0, 8));
  throw new Error(`soak:ci rejected ${result.rejected.length} AI ops`);
}
const at2420 = result.planetsAt[2420];
if (!at2420) throw new Error("soak:ci never reached 2420");
for (const seat of [1, 2]) {
  if ((at2420[seat] ?? 0) < 3) throw new Error(`seat ${seat} has ${at2420[seat] ?? 0} planets by 2420`);
}
const p95 = percentile(result.genMs, 95);
if (p95 > 2000) throw new Error(`turn generation p95 ${p95} ms exceeds 2000 ms`);
const replayed = replaySoak(rules, result.opening, result.ordersByYear);
if (JSON.stringify(replayed) !== JSON.stringify(result.state)) throw new Error("soak:ci replay check failed");
const elapsed = Date.now() - started;
console.log(`soak:ci ok in ${elapsed} ms; p95 ${p95} ms; planets 2420 ${JSON.stringify(at2420)}`);
if (elapsed > 180000) throw new Error("soak:ci exceeded 3 minutes");
