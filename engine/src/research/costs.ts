import { roundHalfAway } from "../race/int.js";
import { asRecord, readNumber, type ResearchConfig } from "./config.js";
import { FIELDS, type Field } from "./fields.js";

/** Stars! levels 1–26 reference sum. The 42-level table must stay within 0.001 of 1.75 times this. */
export const ORIGINAL_REFERENCE_SUM = 677_390;

export type CostTable = {
  maxLevel: number;
  baseCost: readonly number[];
  fileFee: number;
};

export type CostParse = { ok: true; costs: CostTable } | { ok: false; problems: string[] };

export function parseCostTable(document: unknown): CostParse {
  const problems: string[] = [];
  const source = asRecord(document);
  if (!source) return { ok: false, problems: ["research-costs.json must be an object"] };
  const maxLevel = readNumber(source, "maxLevel", problems, "costs");
  const fileFee = readNumber(source, "totalLevelFee", problems, "costs");
  const baseCost = source.baseCost;
  if (!Array.isArray(baseCost) || baseCost.some((item) => typeof item !== "number" || !Number.isFinite(item))) {
    problems.push("costs.baseCost must be a list of numbers");
  }
  if (problems.length > 0 || maxLevel === null || fileFee === null || !Array.isArray(baseCost)) {
    return { ok: false, problems };
  }
  const table = baseCost as number[];
  if (table.length !== maxLevel + 1 || table[0] !== 0) {
    problems.push("cost table must have levels 0..42");
  }
  for (let index = 1; index < table.length; index += 1) {
    const previous = table[index - 1] ?? 0;
    const current = table[index] ?? 0;
    if (current <= previous) {
      problems.push("base costs not strictly increasing");
      break;
    }
  }
  const sum = table.slice(1).reduce((total, value) => total + value, 0);
  const ratio = sum / ORIGINAL_REFERENCE_SUM;
  if (Math.abs(ratio - 1.75) > 0.001) {
    problems.push(`base cost ratio ${ratio.toFixed(5)} not within 0.001 of 1.75`);
  }
  if (source.starsBaseCostSum26 !== undefined && source.starsBaseCostSum26 !== ORIGINAL_REFERENCE_SUM) {
    problems.push("costs.starsBaseCostSum26 does not match the reference sum");
  }
  if (typeof source.baseCostSum === "number" && source.baseCostSum !== sum) {
    problems.push("costs.baseCostSum does not match the table");
  }
  if (Array.isArray(source.cumulative) && source.cumulative[source.cumulative.length - 1] !== sum) {
    problems.push("cumulative total mismatch");
  }
  if (problems.length > 0) return { ok: false, problems };
  return { ok: true, costs: { maxLevel: maxLevel, baseCost: table, fileFee } };
}

export function sumLevels(levels: Record<Field, number>): number {
  return FIELDS.reduce((total, field) => total + levels[field], 0);
}

/** Cost of the next level. `totalLevels` is the empire total before this level is bought. */
export function levelCost(options: {
  costs: CostTable;
  config: ResearchConfig;
  nextLevel: number;
  totalLevels: number;
  factor: number;
  slowTech: boolean;
}): number {
  const base = options.costs.baseCost[options.nextLevel];
  if (base === undefined) throw new Error(`no base cost for level ${options.nextLevel}`);
  const slow = options.slowTech ? options.config.slowTechMultiplier : 1;
  const raw = (base + options.totalLevels * options.config.techFeeCoefficient) * options.factor * slow;
  return roundHalfAway(raw);
}

export function researchPool(resources: number, budgetPct: number): number {
  return roundHalfAway((resources * budgetPct) / 100);
}
