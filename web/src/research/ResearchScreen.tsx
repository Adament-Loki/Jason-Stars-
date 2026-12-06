import { useEffect, useRef, useState } from "react";
import {
  FIELDS,
  allInAllocation,
  evenSplitAllocation,
  isPrimaryField,
  redistributeAllocation,
  researchPool,
  type Field,
} from "@jason-stars/engine/research/client";
import { ApiError } from "../api";
import { subscribeResearchChanged } from "../editor/selection";
import { applyResearchTurn, fetchResearchState, saveAllocation, type ResearchStateDoc } from "./api";
import { PartIcon } from "./icon";
import { openTechTree } from "./TechTree";
import "./research.css";

export function ResearchScreen() {
  const [doc, setDoc] = useState<ResearchStateDoc | null>(null);
  const [budget, setBudget] = useState(15);
  const [allocation, setAllocation] = useState<Record<Field, number> | null>(null);
  const [locks, setLocks] = useState<Record<Field, boolean> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const docRef = useRef<ResearchStateDoc | null>(null);
  const saveTimer = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchResearchState()
      .then((next) => {
        if (!cancelled) adopt(next);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(messageOf(reason));
      });
    return () => {
      cancelled = true;
      if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    };
  }, []);

  useEffect(() => {
    return subscribeResearchChanged(() => {
      void fetchResearchState()
        .then((next) => adopt(next))
        .catch((reason: unknown) => setError(messageOf(reason)));
    });
  }, []);

  function adopt(next: ResearchStateDoc) {
    docRef.current = next;
    setDoc(next);
    setBudget(next.budgetPct);
    setAllocation(recordFrom(next, "allocation"));
    setLocks(locksFrom(next));
    setError(null);
  }

  function queue(nextBudget: number, nextAllocation: Record<Field, number>, nextLocks: Record<Field, boolean>, grPrimary?: Field) {
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      void persist(nextBudget, nextAllocation, nextLocks, grPrimary);
    }, 150);
  }

  async function persist(nextBudget: number, nextAllocation: Record<Field, number>, nextLocks: Record<Field, boolean>, grPrimary?: Field) {
    const current = docRef.current;
    if (!current) return;
    setBusy(true);
    try {
      const saved = current.generalized
        ? await saveAllocation(grPrimary ? { budgetPct: nextBudget, grPrimary } : { budgetPct: nextBudget })
        : await saveAllocation({ budgetPct: nextBudget, allocation: nextAllocation, locks: nextLocks });
      adopt(saved);
    } catch (reason) {
      setError(messageOf(reason));
      const fresh = await fetchResearchState().catch(() => null);
      if (fresh) adopt(fresh);
    } finally {
      setBusy(false);
    }
  }

  function onBudget(value: number) {
    if (!allocation || !locks) return;
    setBudget(value);
    queue(value, allocation, locks);
  }

  function onField(field: Field, value: number) {
    if (!allocation || !locks || doc?.generalized) return;
    const next = redistributeAllocation(allocation, field, value, locks);
    setAllocation(next);
    queue(budget, next, locks);
  }

  function onLock(field: Field) {
    if (!allocation || !locks || doc?.generalized) return;
    const next = { ...locks, [field]: !locks[field] };
    setLocks(next);
    queue(budget, allocation, next);
  }

  function onAllIn(field: Field) {
    if (!allocation || !locks || !doc) return;
    if (doc.generalized) {
      if (!isPrimaryField(field)) return;
      void persist(budget, allocation, locks, field);
      return;
    }
    const next = allInAllocation(field, locks, allocation);
    setAllocation(next);
    void persist(budget, next, locks);
  }

  function onEven() {
    if (!allocation || !locks || !doc) return;
    if (doc.generalized) {
      setError("Even split is not available under Generalized Research.");
      return;
    }
    const next = evenSplitAllocation(locks, allocation);
    setAllocation(next);
    void persist(budget, next, locks);
  }

  function onReset() {
    if (!allocation || !locks || !doc || doc.generalized) return;
    const next = recordFrom(doc, "lastTurnAllocation");
    setAllocation(next);
    void persist(budget, next, locks);
  }

  async function onTurn() {
    setBusy(true);
    setError(null);
    try {
      adopt(await applyResearchTurn());
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  }

  if (!doc || !allocation || !locks) {
    return (
      <section className="research-screen" aria-label="Research">
        <h2>Research</h2>
        <p>{error ?? "Loading the research allocation."}</p>
      </section>
    );
  }

  const pool = researchPool(doc.resourcesPerTurn, budget);
  const total = doc.generalized ? 100 : FIELDS.reduce((sum, field) => sum + allocation[field], 0);
  const levelUps = doc.fields.filter((field) => field.nextCost !== null && field.progress + (doc.projectedShares[field.field] ?? 0) >= field.nextCost);

  return (
    <section className="research-screen" aria-label="Research" data-research-screen>
      <header className="research-head">
        <div>
          <h2>Research</h2>
          <p>
            {doc.name} · {doc.prt}
            {doc.generalized ? " · Generalized Research" : ""}
          </p>
        </div>
        <p className="research-total" aria-live="polite">
          Field split {total}%
        </p>
      </header>

      {error ? (
        <p className="research-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="research-budget">
        <label htmlFor="research-budget">Research budget {budget}%</label>
        <input
          id="research-budget"
          type="range"
          min={0}
          max={100}
          step={1}
          value={budget}
          aria-valuetext={`${budget}% of empire resources, ${pool.toLocaleString("en-US")} resources`}
          onChange={(event) => onBudget(Number(event.target.value))}
        />
        <p>
          {budget}% of {doc.resourcesPerTurn.toLocaleString("en-US")} resources → {pool.toLocaleString("en-US")} this turn.
          {doc.treasury > 0 ? ` Treasury ${doc.treasury.toLocaleString("en-US")}.` : ""}
        </p>
      </div>

      {doc.generalized ? (
        <label className="research-primary">
          Primary field
          <select
            value={doc.grPrimary}
            onChange={(event) => {
              const field = event.target.value;
              if (isPrimaryField(field)) onAllIn(field);
            }}
          >
            {FIELDS.map((field) => (
              <option key={field} value={field}>
                {labelFor(doc, field)}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      <div className="research-actions">
        <button type="button" className="secondary" onClick={openTechTree}>
          Tech tree
        </button>
        <button type="button" onClick={onEven} disabled={busy}>
          Even split
        </button>
        <button type="button" onClick={onReset} disabled={busy || doc.generalized}>
          Reset to last turn
        </button>
        <button type="button" onClick={() => void onTurn()} disabled={busy}>
          Apply research turn
        </button>
      </div>

      <ul className="research-fields">
        {doc.fields.map((row) => {
          const field = isPrimaryField(row.field) ? row.field : null;
          if (!field) return null;
          const value = doc.generalized ? weightNumber(row.weightLabel) : allocation[field];
          const shown = doc.generalized ? (row.weightLabel ?? `${value}%`) : String(allocation[field]);
          const progressMax = row.nextCost ?? Math.max(row.progress, 1);
          const progressPct = row.nextCost === null ? 100 : Math.min(100, (row.progress / progressMax) * 100);
          return (
            <li key={field} className="research-row">
              <div className="research-row-main">
                <div className="research-row-title">
                  <h3>{row.label}</h3>
                  <span>
                    Level {row.level} / {row.maxLevel}
                  </span>
                </div>
                <div
                  className="research-meter"
                  role="progressbar"
                  aria-label={`${row.label} progress`}
                  aria-valuemin={0}
                  aria-valuemax={progressMax}
                  aria-valuenow={row.progress}
                >
                  <span style={{ width: `${progressPct}%` }} />
                </div>
                <p className="research-meta">
                  {row.nextCost === null ? "Maxed" : `Next level ${row.nextCost.toLocaleString("en-US")}`}
                  {" · "}
                  {doc.projectedShares[field] ?? 0} this turn
                  {" · "}
                  {row.estTurns} turns
                  {row.unlocks.length > 0 ? (
                    <span className="next-unlocks">
                      {" · Next: "}
                      {row.unlocks.map((part) => (
                        <span key={part.id} className="next-unlock">
                          <PartIcon image={part.image} size="sm" />
                          {part.name}
                        </span>
                      ))}
                    </span>
                  ) : null}
                </p>
                {row.lockReason ? <p className="research-lock">{row.lockReason}</p> : null}
              </div>
              <div className="research-row-split">
                <label htmlFor={`alloc-${field}`}>
                  Allocation
                  <input
                    id={`alloc-${field}`}
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={Math.round(value)}
                    disabled={row.locked || busy}
                    aria-valuetext={shown}
                    onChange={(event) => onField(field, Number(event.target.value))}
                  />
                </label>
                <input
                  className="research-number"
                  type="number"
                  min={0}
                  max={100}
                  inputMode="numeric"
                  aria-label={`${row.label} allocation percent`}
                  value={doc.generalized ? shown.replace("%", "") : allocation[field]}
                  disabled={row.locked || busy}
                  onChange={(event) => {
                    const parsed = Number(event.target.value);
                    if (Number.isInteger(parsed)) onField(field, parsed);
                  }}
                />
                <button
                  type="button"
                  aria-pressed={row.locked}
                  aria-label={`Lock ${row.label}`}
                  disabled={doc.generalized || busy}
                  onClick={() => onLock(field)}
                >
                  {row.locked ? "Locked" : "Lock"}
                </button>
                <button type="button" disabled={busy || row.locked} onClick={() => onAllIn(field)}>
                  {doc.generalized ? "Make primary" : "All in"}
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      <p className="research-summary">
        Pool {doc.pool.toLocaleString("en-US")}.{" "}
        {doc.fields.map((field) => `${field.label} ${doc.projectedShares[field.field] ?? 0}`).join(", ")}.
        {levelUps.length > 0 ? ` Projected level-ups: ${levelUps.map((field) => field.label).join(", ")}.` : " No projected level-ups."}
      </p>
      {doc.notices.length > 0 ? (
        <ul className="research-notices">
          {doc.notices.map((notice) => (
            <li key={notice}>{notice}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function recordFrom(doc: ResearchStateDoc, key: "allocation" | "lastTurnAllocation"): Record<Field, number> {
  const source = key === "allocation" ? null : doc.lastTurnAllocation;
  const values = {} as Record<Field, number>;
  for (const field of FIELDS) {
    const row = doc.fields.find((item) => item.field === field);
    const saved = source ? source[field] : row?.allocation;
    values[field] = typeof saved === "number" ? saved : 0;
  }
  return values;
}

function locksFrom(doc: ResearchStateDoc): Record<Field, boolean> {
  const values = {} as Record<Field, boolean>;
  for (const field of FIELDS) {
    values[field] = doc.fields.find((item) => item.field === field)?.locked ?? false;
  }
  return values;
}

function labelFor(doc: ResearchStateDoc, field: Field): string {
  return doc.fields.find((item) => item.field === field)?.label ?? field;
}

function weightNumber(label: string | null): number {
  if (!label) return 0;
  const value = Number.parseFloat(label);
  return Number.isFinite(value) ? value : 0;
}

function messageOf(reason: unknown): string {
  if (reason instanceof ApiError) return reason.message;
  if (reason instanceof Error && reason.message) return reason.message;
  return "Could not reach the server.";
}
