import { type Field } from "./fields.js";

export type MaxedFieldPolicy = "redistribute" | "refund";

export type ResearchConfig = {
  maxLevel: number;
  prts: readonly string[];
  generalizedResearch: {
    grPrimaryPct: number;
    grOtherPct: number;
    grNormalizeTo100: boolean;
    lockedFieldEfficiency: number;
  };
  researchBudget: { defaultPct: number; minPct: number; maxPct: number };
  mysteryTraderOnly: boolean;
  propulsion: { startingEngineId: string; heFreePropulsion: number };
  techFeeCoefficient: number;
  costFactors: { cheap: number; normal: number; expensive: number };
  slowTechMultiplier: number;
  featureFlags: { FEATURE_TECH_EDITOR: boolean };
  maxedFieldPolicy: MaxedFieldPolicy;
  miniaturization: { discountPerLevel: number; maxDiscount: number };
  availableSoonThreshold: number;
  policy: { prtGatesOnlyOnEngines: boolean };
  battleSpeed: { min: number; max: number };
  fuel: { coefficientScale: number; distanceScale: number };
  demo: { resourcesPerTurn: number };
};

export type ConfigParse =
  | { ok: true; config: ResearchConfig }
  | { ok: false; problems: string[] };

export function parseResearchConfig(document: unknown): ConfigParse {
  const problems: string[] = [];
  const source = asRecord(document);
  if (!source) return { ok: false, problems: ["research.config.json must be an object"] };

  const maxLevel = readNumber(source, "maxLevel", problems, "config");
  const prts = readStringArray(source.prts, "config.prts", problems);
  const gr = asRecord(source.generalizedResearch);
  if (!gr) problems.push("config.generalizedResearch must be an object");
  const budget = asRecord(source.researchBudget);
  if (!budget) problems.push("config.researchBudget must be an object");
  const propulsion = asRecord(source.propulsion);
  if (!propulsion) problems.push("config.propulsion must be an object");
  const factors = asRecord(source.costFactors);
  if (!factors) problems.push("config.costFactors must be an object");
  const flags = asRecord(source.featureFlags);
  if (!flags) problems.push("config.featureFlags must be an object");

  const grPrimaryPct = gr ? readNumber(gr, "grPrimaryPct", problems, "config.generalizedResearch") : null;
  const grOtherPct = gr ? readNumber(gr, "grOtherPct", problems, "config.generalizedResearch") : null;
  const grNormalizeTo100 = gr ? readBoolean(gr, "grNormalizeTo100", problems, "config.generalizedResearch") : null;
  const lockedFieldEfficiency = gr
    ? readNumberDefault(gr, "lockedFieldEfficiency", 1, problems, "config.generalizedResearch")
    : 1;
  if (grPrimaryPct !== null && grPrimaryPct <= 0) {
    problems.push("config.generalizedResearch.grPrimaryPct must be greater than 0");
  }
  if (grOtherPct !== null && grOtherPct < 0) {
    problems.push("config.generalizedResearch.grOtherPct must be 0 or greater");
  }
  if (grPrimaryPct !== null && grOtherPct !== null && grNormalizeTo100 === false) {
    const total = grPrimaryPct + 7 * grOtherPct;
    if (total !== 100) {
      problems.push(`GR shares sum to ${total} and grNormalizeTo100 is false`);
    }
  }
  if (lockedFieldEfficiency < 0) {
    problems.push("config.generalizedResearch.lockedFieldEfficiency must be 0 or greater");
  }

  const defaultPct = budget ? readNumber(budget, "defaultPct", problems, "config.researchBudget") : null;
  const minPct = budget ? readNumber(budget, "minPct", problems, "config.researchBudget") : null;
  const maxPct = budget ? readNumber(budget, "maxPct", problems, "config.researchBudget") : null;
  if (defaultPct !== null && minPct !== null && maxPct !== null) {
    if (minPct > defaultPct || defaultPct > maxPct) {
      problems.push("config.researchBudget defaultPct must sit between minPct and maxPct");
    }
  }

  const mysteryTraderOnly = readBoolean(source, "mysteryTraderOnly", problems, "config");
  const startingEngineId = propulsion ? readString(propulsion, "startingEngineId", problems, "config.propulsion") : null;
  const heFreePropulsion = propulsion ? readNumber(propulsion, "heFreePropulsion", problems, "config.propulsion") : null;
  if (heFreePropulsion !== null && heFreePropulsion !== 0) {
    problems.push("config.propulsion.heFreePropulsion must be 0");
  }
  const techFeeCoefficient = readNumber(source, "techFeeCoefficient", problems, "config");
  const cheap = factors ? readNumber(factors, "cheap", problems, "config.costFactors") : null;
  const normal = factors ? readNumber(factors, "normal", problems, "config.costFactors") : null;
  const expensive = factors ? readNumber(factors, "expensive", problems, "config.costFactors") : null;
  const slowTechMultiplier = readNumber(source, "slowTechMultiplier", problems, "config");
  const editorFlag = flags ? readBoolean(flags, "FEATURE_TECH_EDITOR", problems, "config.featureFlags") : null;

  const maxedRaw = source.maxedFieldPolicy ?? "redistribute";
  let maxedFieldPolicy: MaxedFieldPolicy = "redistribute";
  if (maxedRaw !== "redistribute" && maxedRaw !== "refund") {
    problems.push("config.maxedFieldPolicy must be redistribute or refund");
  } else {
    maxedFieldPolicy = maxedRaw;
  }

  const mini = asRecord(source.miniaturization);
  const discountPerLevel = mini
    ? readNumber(mini, "discountPerLevel", problems, "config.miniaturization")
    : source.miniaturization === undefined
      ? 0.04
      : null;
  const maxDiscount = mini
    ? readNumber(mini, "maxDiscount", problems, "config.miniaturization")
    : source.miniaturization === undefined
      ? 0.75
      : null;
  if (mini === null && source.miniaturization !== undefined) {
    problems.push("config.miniaturization must be an object");
  }
  const availableSoonThreshold =
    source.availableSoonThreshold === undefined
      ? 3
      : readNumber(source, "availableSoonThreshold", problems, "config");

  const policy = asRecord(source.policy);
  const prtGatesOnlyOnEngines =
    policy === null
      ? source.policy === undefined
        ? true
        : null
      : readBoolean(policy, "prtGatesOnlyOnEngines", problems, "config.policy");
  if (policy === null && source.policy !== undefined) problems.push("config.policy must be an object");

  const battle = asRecord(source.battleSpeed);
  const battleMin = battle ? readNumber(battle, "min", problems, "config.battleSpeed") : source.battleSpeed === undefined ? 1 : null;
  const battleMax = battle ? readNumber(battle, "max", problems, "config.battleSpeed") : source.battleSpeed === undefined ? 8 : null;
  if (battle === null && source.battleSpeed !== undefined) problems.push("config.battleSpeed must be an object");

  const fuel = asRecord(source.fuel);
  const coefficientScale = fuel
    ? readNumber(fuel, "coefficientScale", problems, "config.fuel")
    : source.fuel === undefined
      ? 100
      : null;
  const distanceScale = fuel
    ? readNumber(fuel, "distanceScale", problems, "config.fuel")
    : source.fuel === undefined
      ? 200
      : null;
  if (fuel === null && source.fuel !== undefined) problems.push("config.fuel must be an object");

  const demo = asRecord(source.demo);
  const resourcesPerTurn = demo
    ? readNumber(demo, "resourcesPerTurn", problems, "config.demo")
    : source.demo === undefined
      ? 1000
      : null;
  if (demo === null && source.demo !== undefined) problems.push("config.demo must be an object");

  if (problems.length > 0) return { ok: false, problems };
  if (
    maxLevel === null ||
    prts === null ||
    grPrimaryPct === null ||
    grOtherPct === null ||
    grNormalizeTo100 === null ||
    defaultPct === null ||
    minPct === null ||
    maxPct === null ||
    mysteryTraderOnly === null ||
    startingEngineId === null ||
    heFreePropulsion === null ||
    techFeeCoefficient === null ||
    cheap === null ||
    normal === null ||
    expensive === null ||
    slowTechMultiplier === null ||
    editorFlag === null ||
    discountPerLevel === null ||
    maxDiscount === null ||
    availableSoonThreshold === null ||
    prtGatesOnlyOnEngines === null ||
    battleMin === null ||
    battleMax === null ||
    coefficientScale === null ||
    distanceScale === null ||
    resourcesPerTurn === null
  ) {
    return { ok: false, problems: ["config is incomplete"] };
  }

  const config: ResearchConfig = {
    maxLevel,
    prts,
    generalizedResearch: { grPrimaryPct, grOtherPct, grNormalizeTo100, lockedFieldEfficiency },
    researchBudget: { defaultPct, minPct, maxPct },
    mysteryTraderOnly,
    propulsion: { startingEngineId, heFreePropulsion },
    techFeeCoefficient,
    costFactors: { cheap, normal, expensive },
    slowTechMultiplier,
    featureFlags: { FEATURE_TECH_EDITOR: editorFlag },
    maxedFieldPolicy,
    miniaturization: { discountPerLevel, maxDiscount },
    availableSoonThreshold,
    policy: { prtGatesOnlyOnEngines },
    battleSpeed: { min: battleMin, max: battleMax },
    fuel: { coefficientScale, distanceScale },
    demo: { resourcesPerTurn },
  };
  return { ok: true, config };
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function readNumber(source: Record<string, unknown>, key: string, problems: string[], path: string): number | null {
  const value = source[key];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    problems.push(`${path}.${key} must be a number`);
    return null;
  }
  return value;
}

function readNumberDefault(
  source: Record<string, unknown>,
  key: string,
  fallback: number,
  problems: string[],
  path: string,
): number {
  if (source[key] === undefined) return fallback;
  return readNumber(source, key, problems, path) ?? fallback;
}

export function readBoolean(source: Record<string, unknown>, key: string, problems: string[], path: string): boolean | null {
  const value = source[key];
  if (typeof value !== "boolean") {
    problems.push(`${path}.${key} must be a boolean`);
    return null;
  }
  return value;
}

function readString(source: Record<string, unknown>, key: string, problems: string[], path: string): string | null {
  const value = source[key];
  if (typeof value !== "string" || value.length === 0) {
    problems.push(`${path}.${key} must be text`);
    return null;
  }
  return value;
}

function readStringArray(value: unknown, path: string, problems: string[]): string[] | null {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    problems.push(`${path} must be a list of strings`);
    return null;
  }
  return value as string[];
}

export type CostFactorName = "cheap" | "normal" | "expensive";

export function factorFor(config: ResearchConfig, name: CostFactorName): number {
  return config.costFactors[name];
}

export function emptyFactorMap(name: CostFactorName): Record<Field, CostFactorName> {
  return {
    energy: name,
    weapons: name,
    propulsion: name,
    construction: name,
    electronics: name,
    biotechnology: name,
    miniaturization: name,
    planetary: name,
  };
}
