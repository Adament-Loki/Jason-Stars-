import type { ResearchConfig } from "./config.js";
import { evenAllocation, largestRemainder, splitEvenly } from "./allocate.js";
import { FIELDS, emptyLevels, isField, type Field } from "./fields.js";

export type AllocationRejection = { ok: false; message: string };
export type AllocationAcceptance = { ok: true };

export function redistributeAllocation(
  current: Record<Field, number>,
  field: Field,
  requested: number,
  locked: Record<Field, boolean>,
): Record<Field, number> {
  if (locked[field]) return { ...current };
  const lockedSum = FIELDS.filter((name) => locked[name]).reduce((sum, name) => sum + current[name], 0);
  const value = clamp(Math.round(requested), 0, Math.max(0, 100 - lockedSum));
  const others = FIELDS.filter((name) => name !== field && !locked[name]);
  const result = { ...current, [field]: value };
  const delta = value - current[field];
  if (delta === 0 || others.length === 0) return forceTotal(result, locked, field);
  const pool = others.reduce((sum, name) => sum + Math.max(0, current[name]), 0);
  if (delta > 0) {
    const take = Math.min(delta, pool);
    const weights = emptyLevels(0);
    for (const name of others) weights[name] = Math.max(0, current[name]);
    const removed = pool <= 0 ? splitEvenly(take, others) : largestRemainder(take, weights);
    for (const name of others) result[name] = Math.max(0, current[name] - removed[name]);
    result[field] = current[field] + take;
  } else {
    const freed = -delta;
    const weights = emptyLevels(0);
    for (const name of others) weights[name] = Math.max(0, current[name]);
    const added = pool <= 0 ? splitEvenly(freed, others) : largestRemainder(freed, weights);
    for (const name of others) result[name] = current[name] + added[name];
  }
  return forceTotal(result, locked, field);
}

export function allInAllocation(field: Field, locked: Record<Field, boolean>, current: Record<Field, number>): Record<Field, number> {
  if (locked[field]) return { ...current };
  return redistributeAllocation(current, field, 100, locked);
}

export function evenSplitAllocation(locked: Record<Field, boolean>, current: Record<Field, number>): Record<Field, number> {
  const lockedSum = FIELDS.filter((field) => locked[field]).reduce((sum, field) => sum + current[field], 0);
  const open = FIELDS.filter((field) => !locked[field]);
  if (open.length === 0) return { ...current };
  const base = splitEvenly(Math.max(0, 100 - lockedSum), open);
  const result = { ...current };
  for (const field of open) result[field] = base[field];
  if (open.length === FIELDS.length) return evenAllocation();
  return forceTotal(result, locked, open[0] ?? "energy");
}

export function focusAllocation(missingCost: Record<Field, number>, locked: Record<Field, boolean>, current: Record<Field, number>): Record<Field, number> {
  const open = FIELDS.filter((field) => !locked[field]);
  const weights = emptyLevels(0);
  for (const field of open) weights[field] = Math.max(0, missingCost[field]);
  const weightSum = open.reduce((sum, field) => sum + weights[field], 0);
  if (weightSum <= 0) return evenSplitAllocation(locked, current);
  const lockedSum = FIELDS.filter((field) => locked[field]).reduce((sum, field) => sum + current[field], 0);
  const shares = largestRemainder(Math.max(0, 100 - lockedSum), weights);
  const result = { ...current };
  for (const field of open) result[field] = shares[field];
  return forceTotal(result, locked, open[0] ?? "energy");
}

export function validateAllocation(options: {
  allocation: Record<Field, number> | null;
  budgetPct: number;
  config: ResearchConfig;
  generalized: boolean;
  locks: Record<Field, boolean>;
  previous: Record<Field, number>;
  previousLocks: Record<Field, boolean>;
}): AllocationAcceptance | AllocationRejection {
  const { minPct, maxPct } = options.config.researchBudget;
  if (!Number.isInteger(options.budgetPct) || options.budgetPct < minPct || options.budgetPct > maxPct) {
    return { ok: false, message: `Research budget must be an integer from ${minPct} to ${maxPct}.` };
  }
  if (options.generalized) {
    if (options.allocation) {
      return { ok: false, message: "Generalized Research fixes the field split. Change the primary field instead." };
    }
    return { ok: true };
  }
  if (!options.allocation) return { ok: false, message: "Field allocations must total 100." };
  let total = 0;
  for (const field of FIELDS) {
    const value = options.allocation[field];
    if (!Number.isInteger(value) || value < 0 || value > 100) {
      return { ok: false, message: "Field allocations must be integers from 0 to 100 and total 100." };
    }
    total += value;
    if (options.previousLocks[field] && value !== options.previous[field]) {
      return { ok: false, message: `${fieldLabel(field)} is locked.` };
    }
  }
  if (total !== 100) return { ok: false, message: "Field allocations must be integers from 0 to 100 and total 100." };
  for (const field of FIELDS) {
    if (typeof options.locks[field] !== "boolean") return { ok: false, message: "Each field lock must be true or false." };
  }
  return { ok: true };
}

export function readAllocation(value: unknown): Record<Field, number> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const source = value as Record<string, unknown>;
  const allocation = emptyLevels(0);
  for (const field of FIELDS) {
    const entry = source[field];
    if (typeof entry !== "number") return null;
    allocation[field] = entry;
  }
  return allocation;
}

export function readLocks(value: unknown, fallback: Record<Field, boolean>): Record<Field, boolean> | null {
  if (value === undefined) return { ...fallback };
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const source = value as Record<string, unknown>;
  const locks = { ...fallback };
  for (const field of FIELDS) {
    if (source[field] === undefined) continue;
    if (typeof source[field] !== "boolean") return null;
    locks[field] = source[field] as boolean;
  }
  return locks;
}

export function fieldLabel(field: Field): string {
  if (field === "planetary") return "Planetary/Orbital";
  return field.charAt(0).toUpperCase() + field.slice(1);
}

export function isPrimaryField(value: unknown): value is Field {
  return typeof value === "string" && isField(value);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function forceTotal(
  result: Record<Field, number>,
  locked: Record<Field, boolean>,
  preferred: Field,
): Record<Field, number> {
  const next = { ...result };
  for (const field of FIELDS) next[field] = Math.max(0, Math.round(next[field]));
  let drift = 100 - FIELDS.reduce((sum, field) => sum + next[field], 0);
  const order = [preferred, ...FIELDS.filter((field) => field !== preferred && !locked[field])];
  for (const field of order) {
    if (drift === 0) break;
    if (locked[field]) continue;
    if (drift > 0) {
      next[field] += drift;
      drift = 0;
    } else {
      const take = Math.min(next[field], -drift);
      next[field] -= take;
      drift += take;
    }
  }
  return next;
}
