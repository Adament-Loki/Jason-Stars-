import type { CostFactorName, ResearchConfig } from "./config.js";
import { FIELDS, emptyLevels, type Field } from "./fields.js";

const RATE_NAME: CostFactorName[] = ["cheap", "normal", "expensive"];

export type ResearchProfile = {
  prt: string;
  lrts: string[];
  factors: Record<Field, number>;
  factorNames: Record<Field, CostFactorName>;
  startingTech: Record<Field, number>;
  generalized: boolean;
  slowTech: boolean;
  name: string;
};

export function researchProfileFromRace(
  input: {
    prt: string;
    lrts: readonly string[];
    rates: readonly number[];
    tech: readonly number[];
    name?: string;
  },
  config: ResearchConfig,
): { ok: true; profile: ResearchProfile } | { ok: false; message: string } {
  if (!config.prts.includes(input.prt)) return { ok: false, message: "Unknown primary trait." };
  const factorNames = emptyNames();
  const factors = emptyLevels(config.costFactors.normal);
  const startingTech = emptyLevels(0);
  FIELDS.forEach((field, index) => {
    if (index < 6) {
      const rate = input.rates[index];
      const name = rate === 0 || rate === 1 || rate === 2 ? RATE_NAME[rate] : "normal";
      factorNames[field] = name ?? "normal";
      factors[field] = config.costFactors[factorNames[field]];
      const level = input.tech[index];
      startingTech[field] = typeof level === "number" ? Math.max(0, Math.min(config.maxLevel, Math.trunc(level))) : 0;
    }
  });
  return {
    ok: true,
    profile: {
      prt: input.prt,
      lrts: [...input.lrts],
      factors,
      factorNames,
      startingTech,
      generalized: input.lrts.includes("GeneralizedResearch"),
      slowTech: false,
      name: input.name ?? input.prt,
    },
  };
}

function emptyNames(): Record<Field, CostFactorName> {
  return {
    energy: "normal",
    weapons: "normal",
    propulsion: "normal",
    construction: "normal",
    electronics: "normal",
    biotechnology: "normal",
    miniaturization: "normal",
    planetary: "normal",
  };
}
