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
import { applyResearchTurn, fetchPart, fetchResearchState, saveAllocation, type PartDocument, type ResearchField, type ResearchStateDoc } from "./api";
import { PartIcon } from "./icon";
import { openTechTree } from "./TechTree";
import "./research.css";

export function ResearchScreen(props: { gameId?: string; submitted?: boolean; onChanged?: () => Promise<void> } = {}) {
  const gameId = props.gameId;
  const [doc, setDoc] = useState<ResearchStateDoc | null>(null);
  const [budget, setBudget] = useState(15);
  const [allocation, setAllocation] = useState<Record<Field, number> | null>(null);
  const [locks, setLocks] = useState<Record<Field, boolean> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<PartDocument["part"] | null>(null);
  const docRef = useRef<ResearchStateDoc | null>(null);
  const saveTimer = useRef<number | null>(null);
  const leaveTimer = useRef<number | null>(null);
  const editGen = useRef(0);
  const detailCache = useRef(new Map<string, PartDocument["part"]>());

  useEffect(() => {
    let cancelled = false;
    fetchResearchState(gameId)
      .then((next) => {
        if (!cancelled) adopt(next);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(messageOf(reason));
      });
    return () => {
      cancelled = true;
      if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
      if (leaveTimer.current !== null) window.clearTimeout(leaveTimer.current);
    };
  }, [gameId]);

  useEffect(() => {
    return subscribeResearchChanged(() => {
      void fetchResearchState(gameId)
        .then((next) => adopt(next))
        .catch((reason: unknown) => setError(messageOf(reason)));
    });
  }, [gameId]);

  useEffect(() => {
    if (!previewId) {
      setDetail(null);
      return;
    }
    const cached = detailCache.current.get(previewId);
    if (cached) {
      setDetail(cached);
      return;
    }
    let cancelled = false;
    fetchPart(previewId, gameId)
      .then((document) => {
        if (cancelled) return;
        detailCache.current.set(previewId, document.part);
        setDetail(document.part);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(messageOf(reason));
      });
    return () => {
      cancelled = true;
    };
  }, [previewId, gameId]);

  function adopt(next: ResearchStateDoc) {
    docRef.current = next;
    setDoc(next);
    setBudget(next.budgetPct);
    setAllocation(recordFrom(next, "allocation"));
    setLocks(locksFrom(next));
    setError(null);
  }

  function queue(nextBudget: number, nextAllocation: Record<Field, number>, nextLocks: Record<Field, boolean>, grPrimary?: Field) {
    editGen.current += 1;
    const gen = editGen.current;
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      void persist(nextBudget, nextAllocation, nextLocks, grPrimary, gen);
    }, 80);
  }

  async function persist(nextBudget: number, nextAllocation: Record<Field, number>, nextLocks: Record<Field, boolean>, grPrimary?: Field, gen?: number) {
    const current = docRef.current;
    if (!current) return;
    setBusy(true);
    try {
      const saved = current.generalized
        ? await saveAllocation(grPrimary ? { budgetPct: nextBudget, grPrimary } : { budgetPct: nextBudget }, gameId)
        : await saveAllocation({ budgetPct: nextBudget, allocation: nextAllocation, locks: nextLocks }, gameId);
      if (gen === undefined || gen === editGen.current) adopt(saved);
      if (props.onChanged) await props.onChanged();
    } catch (reason) {
      setError(messageOf(reason));
      const fresh = await fetchResearchState(gameId).catch(() => null);
      if (fresh && (gen === undefined || gen === editGen.current)) adopt(fresh);
    } finally {
      setBusy(false);
    }
  }

  function onBudget(value: number) {
    if (!allocation || !locks) return;
    const next = Math.max(0, Math.min(100, Math.round(value)));
    setBudget(next);
    queue(next, allocation, locks);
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

  function showPart(id: string) {
    if (leaveTimer.current !== null) window.clearTimeout(leaveTimer.current);
    setPreviewId(id);
  }

  function leavePart() {
    if (leaveTimer.current !== null) window.clearTimeout(leaveTimer.current);
    leaveTimer.current = window.setTimeout(() => {
      setPreviewId((current) => (current === pinnedId ? current : null));
    }, 180);
  }

  function togglePin(id: string) {
    if (pinnedId === id) {
      setPinnedId(null);
      setPreviewId(null);
      return;
    }
    setPinnedId(id);
    setPreviewId(id);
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
  const rows = doc.fields.filter((row): row is ResearchField & { field: Field } => isPrimaryField(row.field));

  return (
    <section className="research-screen" aria-label="Research" data-research-screen>
      <header className="research-head">
        <h2>Research</h2>
        <p>
          {doc.name} · {doc.prt}
          {doc.generalized ? " · Generalized Research" : ""}
        </p>
      </header>

      {error ? (
        <p className="research-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="research-budget">
        <div className="research-budget-main">
          <label htmlFor="research-budget">Research budget {budget}%</label>
          <div className="research-budget-controls">
            <input
              id="research-budget"
              type="range"
              min={0}
              max={100}
              step={1}
              value={budget}
              aria-valuetext={`${budget}% of empire resources, ${pool.toLocaleString("en-US")} resources`}
              disabled={props.submitted}
              onChange={(event) => onBudget(Number(event.target.value))}
            />
            <input
              id="research-budget-number"
              className="research-pct"
              type="number"
              min={0}
              max={100}
              step={1}
              value={budget}
              aria-label="Research budget percent"
              disabled={props.submitted}
              onChange={(event) => {
                const next = Number(event.target.value);
                if (Number.isFinite(next)) onBudget(next);
              }}
            />
          </div>
          <p>
            {budget}% of {doc.resourcesPerTurn.toLocaleString("en-US")} → {pool.toLocaleString("en-US")} this turn
            {doc.treasury > 0 ? ` · Treasury ${doc.treasury.toLocaleString("en-US")}` : ""}
          </p>
        </div>
        <ul className="research-splits" aria-label="Field allocation">
          {rows.map((row) => {
            const field = row.field;
            const value = doc.generalized ? weightNumber(row.weightLabel) : allocation[field];
            const shown = doc.generalized ? (row.weightLabel ?? `${value}%`) : `${allocation[field]}%`;
            const held = row.locked || doc.generalized || Boolean(props.submitted);
            return (
              <li key={field} className="research-chip">
                <span>{row.label}</span>
                <input
                  className="research-slider"
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={value}
                  aria-label={`${row.label} percent`}
                  disabled={held}
                  onChange={(event) => onField(field, Number(event.target.value))}
                />
                <input
                  className="research-pct"
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={value}
                  aria-label={`${row.label} allocation`}
                  disabled={held}
                  onChange={(event) => {
                    const next = Number(event.target.value);
                    if (Number.isFinite(next)) onField(field, next);
                  }}
                />
                <span className="research-chip-value">{shown}</span>
              </li>
            );
          })}
        </ul>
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
        <button type="button" onClick={onEven} disabled={busy || props.submitted}>
          Even split
        </button>
        <button type="button" onClick={onReset} disabled={busy || doc.generalized || props.submitted}>
          Reset to last turn
        </button>
        {gameId ? null : (
          <button type="button" onClick={() => void onTurn()} disabled={busy}>
            Apply research turn
          </button>
        )}
      </div>

      <ul className="research-fields">
        {rows.map((row) => {
          const field = row.field;
          const value = doc.generalized ? weightNumber(row.weightLabel) : allocation[field];
          const shown = doc.generalized ? (row.weightLabel ?? `${value}%`) : String(allocation[field]);
          const held = row.locked || doc.generalized || Boolean(props.submitted);
          const nextLevel = row.nextCost === null ? null : row.level + 1;
          const resourcesLeft = row.nextCost === null ? null : Math.max(0, row.nextCost - row.progress);
          const turns = turnsToNext(resourcesLeft, doc.projectedShares[field] ?? 0);
          const open = previewId !== null && row.unlocks.some((part) => part.id === previewId);
          return (
            <li key={field} className="research-row" onMouseLeave={leavePart}>
              <div className="research-row-body">
                <div className="research-facts">
                  <h3>{row.label}</h3>
                  <p>{costLine(row)}</p>
                  <p>Current Level: {row.level}</p>
                  <p>Next Level: {nextLevel ?? "—"}</p>
                  <p>Resources to Next Level: {resourcesLeft === null ? "—" : resourcesLeft.toLocaleString("en-US")}</p>
                  <p>Turns to Reach next level: {turns}</p>
                  <p className="research-alloc">
                    Percent Allocated: {shown}
                    <input
                      className="research-slider"
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={doc.generalized ? value : allocation[field]}
                      aria-label={`${row.label} allocation slider`}
                      disabled={held}
                      onChange={(event) => onField(field, Number(event.target.value))}
                    />
                    <input
                      className="research-pct"
                      type="number"
                      min={0}
                      max={100}
                      step={1}
                      value={doc.generalized ? value : allocation[field]}
                      aria-label={`${row.label} allocation percent`}
                      disabled={held}
                      onChange={(event) => {
                        const next = Number(event.target.value);
                        if (Number.isFinite(next)) onField(field, next);
                      }}
                    />
                    <button
                      type="button"
                      className="research-step"
                      aria-pressed={row.locked}
                      aria-label={`Lock ${row.label}`}
                      disabled={doc.generalized || Boolean(props.submitted)}
                      onClick={() => onLock(field)}
                    >
                      {row.locked ? "Locked" : "Lock"}
                    </button>
                  </p>
                  {row.lockReason ? <p className="research-lock">{row.lockReason}</p> : null}
                </div>
                <ul className="research-upcoming" aria-label={`Next techs for ${row.label}`}>
                  {row.unlocks.length === 0 ? <li className="research-upcoming-empty">No further techs</li> : null}
                  {row.unlocks.map((part) => (
                    <li key={part.id}>
                      <button
                        type="button"
                        className="research-tech"
                        aria-pressed={pinnedId === part.id}
                        onMouseEnter={() => showPart(part.id)}
                        onFocus={() => showPart(part.id)}
                        onClick={() => togglePin(part.id)}
                      >
                        <PartIcon image={part.image} size="sm" />
                        <span className="research-tech-level">Level {part.level}</span>
                        <span className="research-tech-name">{part.name}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
              {open && detail && detail.id === previewId ? <PartSpecs part={detail} pinned={pinnedId === detail.id} /> : null}
            </li>
          );
        })}
      </ul>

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

function PartSpecs({ part, pinned }: { part: PartDocument["part"]; pinned: boolean }) {
  return (
    <div className="research-specs" role="region" aria-label={`${part.name} specs`}>
      <PartIcon image={part.image} size="md" />
      <div>
        <h3>
          {part.name}
          {pinned ? " · pinned" : ""}
        </h3>
        <p>{part.description}</p>
        <p>
          Mass {part.mass}. Cost {part.cost.resources.toLocaleString("en-US")} resources, {part.cost.ironium} ironium, {part.cost.boranium} boranium, {part.cost.germanium} germanium.
        </p>
        {part.stats.length > 0 ? (
          <ul>
            {part.stats.map((stat) => (
              <li key={stat.label}>
                {stat.label}: {stat.value}
              </li>
            ))}
          </ul>
        ) : null}
        {part.hullRules.length > 0 ? <p>{part.hullRules.join(". ")}.</p> : null}
      </div>
    </div>
  );
}

function turnsToNext(resourcesLeft: number | null, share: number): string {
  if (resourcesLeft === null) return "—";
  if (resourcesLeft === 0) return "0";
  if (share <= 0) return "—";
  return String(Math.ceil(resourcesLeft / share));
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

function costLine(row: { costRate: string; costNote: string | null }): string {
  if (row.costRate === "cheap" && row.costNote) return `Cheap: ${row.costNote}`;
  if (row.costRate === "expensive" && row.costNote) return `Expensive: ${row.costNote}`;
  return "Normal";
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
