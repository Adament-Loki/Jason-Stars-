import { useEffect, useId, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  AR_RES_MAX,
  AR_RES_MIN,
  ECONOMY,
  HANDICAP_USES,
  LRTS,
  PRTS,
  PRTS_BY_ID,
  TECH_FIELDS,
  TECH_MAX,
  TECH_MIN,
  TECH_RANGE,
  axisCentre,
  defaultRace,
  economyPoints,
  effectiveBaseline,
  escalatedLrt,
  expensiveBaselineRaise,
  gPrime,
  habGrowthTerm,
  habitability,
  handicap,
  raceFromJson,
  raceToJson,
  techCurve,
  terms,
  tri,
  validate,
  RaceJsonError,
  type Axis3,
  type Handicap,
  type HandicapUse,
  type PrtId,
  type Race,
  type Tech6,
  type Term,
} from "@jason-stars/engine/race";
import "./wizard.css";

const PAGES = [
  "Identity and PRT",
  "Lesser traits",
  "Habitability and growth",
  "Economy",
  "Research",
  "Review and Handicap",
] as const;

const AXES = ["Gravity", "Temperature", "Radiation"] as const;

const ICONS = [
  { name: "Star", d: "M12 2.5l2.6 6.4 6.9.6-5.2 4.4 1.6 6.7L12 17.8 6.1 20.6l1.6-6.7L2.5 9.5l6.9-.6z" },
  { name: "Comet", d: "M4 16c2-6 4.2-8 8-8 3.2 0 5.2 1.6 8 6M8 16h8M10 19h4" },
  { name: "Orbit", d: "M12 4a8 8 0 100 16 8 8 0 000-16zm0 4v4l3 2" },
  { name: "Scroll", d: "M6 4h9l4 4v12H6zM15 4v4h4" },
  { name: "Cross", d: "M5 12h14M12 5v14" },
  { name: "Peak", d: "M4 18l8-13 8 13H4z" },
  { name: "Crate", d: "M4 8h16v11H4zM8 8V5h8v3" },
  { name: "Gem", d: "M12 3l8 6v6l-8 6-8-6V9z" },
] as const;

const STORAGE_KEY = "jason-stars.race";
const habCache = new Map<string, number>();

type Editor = {
  race: Race;
  setRace: (race: Race) => void;
  errors: string[];
  score: number;
  pending: boolean;
  points: number;
  rows: Term[];
  bought: Handicap;
};

function signed(points: number): string {
  return points > 0 ? `+${points}` : String(points);
}

function balanceTone(points: number): string {
  if (points < 0) return "balance-low";
  if (points > 50) return "balance-high";
  return "balance-ok";
}

function habKey(race: Race): string {
  return `${race.lo.join(",")}|${race.hi.join(",")}|${race.imm.map((flag) => (flag ? 1 : 0)).join(",")}`;
}

function copyTech(values: Tech6): Tech6 {
  return [values[0], values[1], values[2], values[3], values[4], values[5]];
}

function copyAxis(values: Axis3): Axis3 {
  return [values[0], values[1], values[2]];
}

function moveBand(lo: number, hi: number, delta: number): [number, number] {
  let nextLo = lo + delta;
  let nextHi = hi + delta;
  if (nextLo < 0) {
    nextHi -= nextLo;
    nextLo = 0;
  }
  if (nextHi > 200) {
    nextLo -= nextHi - 200;
    nextHi = 200;
  }
  if (nextLo < 0) nextLo = 0;
  return [nextLo, nextHi];
}

function widenBand(lo: number, hi: number, step: number): [number, number] {
  return [Math.max(0, lo - step), Math.min(200, hi + step)];
}

function narrowBand(lo: number, hi: number, step: number): [number, number] {
  let room = hi - lo - 40;
  if (room <= 0) return [lo, hi];
  const each = Math.min(step, Math.floor(room / 2));
  let nextLo = lo + each;
  let nextHi = hi - each;
  room -= each * 2;
  const extra = Math.min(Math.max(step - each, 0), room);
  nextHi -= extra;
  if (nextHi - nextLo < 40) return [lo, hi];
  return [nextLo, nextHi];
}

function isDirty(race: Race): boolean {
  return JSON.stringify(raceToJson(race)) !== JSON.stringify(raceToJson(defaultRace(race.prt)));
}

function clampTechToBaseline(race: Race): Race {
  const baseline = effectiveBaseline(race);
  const tech = copyTech(race.tech);
  for (let index = 0; index < 6; index += 1) {
    const base = baseline[index] ?? 0;
    const min = Math.max(TECH_MIN, base - TECH_RANGE);
    const max = Math.min(TECH_MAX, base + TECH_RANGE);
    const level = tech[index] ?? base;
    tech[index] = Math.min(max, Math.max(min, level));
  }
  return { ...race, tech };
}

function useHabScore(race: Race): { score: number; pending: boolean } {
  const key = habKey(race);
  const [score, setScore] = useState(() => {
    const initial = habitability(race);
    habCache.set(habKey(race), initial);
    return initial;
  });
  const [pending, setPending] = useState(false);
  useEffect(() => {
    const cached = habCache.get(key);
    if (cached !== undefined) {
      setScore(cached);
      setPending(false);
      return;
    }
    setPending(true);
    const timer = window.setTimeout(() => {
      const next = habitability(race);
      habCache.set(key, next);
      setScore(next);
      setPending(false);
    }, 100);
    return () => window.clearTimeout(timer);
  }, [key, race]);
  return { score, pending };
}

function errorsMatching(errors: string[], prefix: string): string[] {
  return errors.filter((error) => error === prefix || error.startsWith(prefix));
}

export function RaceWizard({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const [race, setRace] = useState(() => defaultRace("JoAT"));
  const [page, setPage] = useState(0);
  const [pendingPrt, setPendingPrt] = useState<PrtId | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { score, pending } = useHabScore(race);
  const rows = useMemo(() => terms(race, score), [race, score]);
  const points = useMemo(() => rows.reduce((sum, row) => sum + row.points, 0), [rows]);
  const errors = useMemo(() => validate(race, points), [race, points]);
  const bought = useMemo(() => handicap(race, points), [race, points]);
  const pageTitle = PAGES[page] ?? PAGES[0];

  useEffect(() => {
    pageRef.current?.scrollTo(0, 0);
  }, [page]);

  useEffect(() => {
    const node = dialogRef.current;
    if (!node) return;
    if (!node.open) node.showModal();
    return () => {
      if (node.open) node.close();
    };
  }, []);

  function applyPrt(next: PrtId) {
    const fresh = defaultRace(next);
    fresh.name = race.name;
    fresh.plural = race.plural;
    fresh.icon = race.icon;
    setRace(fresh);
    setPendingPrt(null);
  }

  function choosePrt(next: PrtId) {
    if (next === race.prt) return;
    if (isDirty(race)) setPendingPrt(next);
    else applyPrt(next);
  }

  function finish() {
    const freshErrors = validate(race);
    if (freshErrors.length > 0) {
      setNotice(freshErrors[0] ?? "This race cannot be saved.");
      return;
    }
    const body = JSON.stringify(raceToJson(race), null, 2);
    localStorage.setItem(STORAGE_KEY, body);
    const blob = new Blob([body], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${race.name.replace(/[^\w.-]+/g, "-") || "race"}.race.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setNotice(`Saved ${race.name}. Balance recomputed at ${points}.`);
  }

  function loadText(text: string) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      setNotice("That file is not JSON.");
      return;
    }
    try {
      const loaded = raceFromJson(parsed);
      const recomputed = terms(loaded).reduce((sum, row) => sum + row.points, 0);
      setRace(loaded);
      setPendingPrt(null);
      setNotice(`Loaded ${loaded.name}. Balance recomputed at ${recomputed}.`);
    } catch (reason) {
      setNotice(reason instanceof RaceJsonError ? reason.message : "Could not read that race.");
    }
  }

  const editor: Editor = { race, setRace, errors, score, pending, points, rows, bought };

  return (
    <dialog
      ref={dialogRef}
      className="race-wizard"
      aria-labelledby={titleId}
      onCancel={(event) => {
        if (pendingPrt) {
          event.preventDefault();
          setPendingPrt(null);
          return;
        }
        event.preventDefault();
        onClose();
      }}
    >
      <div className="wizard-shell">
        <div className="wizard-main">
          <header className="wizard-head">
            <div>
              <p className="eyebrow">Custom Race Wizard · Step {page + 1} of 6</p>
              <h2 id={titleId}>{pageTitle}</h2>
            </div>
            <button type="button" className="secondary" onClick={onClose}>
              Close
            </button>
          </header>
          <div className="wizard-page" ref={pageRef}>
            {notice ? (
              <p className="wizard-notice" role="status">
                {notice}
              </p>
            ) : null}
            {page === 0 ? <IdentityPage editor={editor} onPrt={choosePrt} onLoad={loadText} /> : null}
            {page === 1 ? <LrtPage editor={editor} /> : null}
            {page === 2 ? <HabPage editor={editor} /> : null}
            {page === 3 ? <EconomyPage editor={editor} /> : null}
            {page === 4 ? <ResearchPage editor={editor} /> : null}
            {page === 5 ? <ReviewPage editor={editor} /> : null}
          </div>
          <footer className="wizard-foot">
            <button type="button" className="secondary" disabled={page === 0} onClick={() => setPage((current) => current - 1)}>
              Back
            </button>
            <div>
              {page < 5 ? (
                <button type="button" onClick={() => setPage((current) => current + 1)}>
                  Next
                </button>
              ) : (
                <button type="button" disabled={errors.length > 0 || pending} onClick={finish}>
                  Finish
                </button>
              )}
            </div>
          </footer>
        </div>
        <BalancePanel editor={editor} />
      </div>
      {pendingPrt ? (
        <div className="confirm" role="alertdialog" aria-labelledby="prt-confirm-title" aria-modal="true">
          <div className="confirm-card">
            <h3 id="prt-confirm-title">Reset to {PRTS_BY_ID[pendingPrt].name}?</h3>
            <p>This resets habitat, traits, economy, and research to that trait's defaults. The name and icon stay.</p>
            <div>
              <button type="button" className="secondary" autoFocus onClick={() => setPendingPrt(null)}>
                Cancel
              </button>
              <button type="button" onClick={() => applyPrt(pendingPrt)}>
                Reset
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}

function BalancePanel({ editor }: { editor: Editor }) {
  const { points, rows, pending, errors } = editor;
  const balanceErrors = errorsMatching(errors, "balance below 0");
  return (
    <aside className={`balance-panel ${balanceTone(points)}`} aria-live="polite" aria-busy={pending}>
      <p className="balance-kicker">Balance</p>
      <p className="balance-value">{points}</p>
      {pending ? <p className="balance-note">Updating habitability…</p> : null}
      {points > 50 ? <p className="balance-note">Points above 50 are lost.</p> : null}
      {balanceErrors.map((error) => (
        <p key={error} className="field-error" role="alert">
          {error}
        </p>
      ))}
      <ul className="term-list">
        {rows.map((row) => (
          <li key={row.label}>
            <span>{row.label}</span>
            <span>{signed(row.points)}</span>
          </li>
        ))}
      </ul>
    </aside>
  );
}

function IdentityPage({ editor, onPrt, onLoad }: { editor: Editor; onPrt: (prt: PrtId) => void; onLoad: (text: string) => void }) {
  const { race, setRace } = editor;
  const fileRef = useRef<HTMLInputElement>(null);
  const def = PRTS_BY_ID[race.prt];
  return (
    <>
      <div className="wizard-grid">
        <label>
          Name
          <input value={race.name} onChange={(event) => setRace({ ...race, name: event.target.value })} />
        </label>
        <label>
          Plural name
          <input value={race.plural} onChange={(event) => setRace({ ...race, plural: event.target.value })} />
        </label>
      </div>
      <div>
        <p className="hint">Icon</p>
        <div className="icon-row" role="radiogroup" aria-label="Icon">
          {ICONS.map((icon, index) => (
            <button
              key={icon.name}
              type="button"
              role="radio"
              aria-checked={race.icon === index}
              aria-label={icon.name}
              aria-pressed={race.icon === index}
              onClick={() => setRace({ ...race, icon: index })}
            >
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                <path d={icon.d} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
              </svg>
            </button>
          ))}
        </div>
      </div>
      <div className="choice-row" role="radiogroup" aria-label="Primary racial trait">
        {PRTS.map((id) => (
          <label key={id} className="choice">
            <input
              type="radio"
              name="prt"
              value={id}
              checked={race.prt === id}
              onChange={() => onPrt(id)}
            />
            <span>
              {PRTS_BY_ID[id].name} ({id})
            </span>
          </label>
        ))}
      </div>
      <section className="summary" aria-label={`${def.name} summary`}>
        <h3>{def.name}</h3>
        <p className="hint">Pool {def.pool}. Price 0. Baseline tech and baked traits are included.</p>
        <p className="baseline">
          Baseline:{" "}
          {TECH_FIELDS.map((field, index) => (
            <span key={field}>
              {field} {def.baseline[index] ?? 0}
            </span>
          ))}
        </p>
        <p>Baked LRTs: {def.baked.length > 0 ? def.baked.join(", ") : "none"}</p>
        <ul>
          {def.abilities.map((ability) => (
            <li key={ability.name}>
              {ability.name} ({signed(ability.points)})
            </li>
          ))}
        </ul>
      </section>
      <div className="choice-row">
        <button type="button" className="secondary" onClick={() => fileRef.current?.click()}>
          Load race JSON
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            void file.text().then(onLoad);
            event.target.value = "";
          }}
        />
      </div>
    </>
  );
}

function LrtPage({ editor }: { editor: Editor }) {
  const { race, setRace, errors } = editor;
  const baked = new Set(PRTS_BY_ID[race.prt].baked);
  const net = escalatedLrt(race.lrts) - escalatedLrt(PRTS_BY_ID[race.prt].baked);
  const duplicate = errorsMatching(errors, "unknown or duplicate LRT");
  const forbidden = errors.filter((error) => error.includes("cannot take"));
  return (
    <>
      <p className="hint">
        Net LRT cost {signed(net)}. A positive cost spends points. Baked traits start included; untick one to take the refund.
      </p>
      {duplicate.map((error) => (
        <p key={error} className="field-error" role="alert">
          {error}
        </p>
      ))}
      <div className="lrt-list">
        {LRTS.map((lrt) => {
          const checked = race.lrts.includes(lrt.id);
          const blocked = race.prt === "WM" && lrt.id === "AdvancedMinefields";
          const reasonId = blocked ? "wm-minefields" : undefined;
          const withIt = checked ? race.lrts : [...race.lrts, lrt.id];
          const marginal = escalatedLrt(withIt) - escalatedLrt(withIt.filter((name) => name !== lrt.id));
          return (
            <label key={lrt.id} className="lrt">
              <header>
                <span>
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={blocked && !checked}
                    aria-describedby={reasonId}
                    onChange={(event) => {
                      const next = event.target.checked
                        ? [...race.lrts, lrt.id]
                        : race.lrts.filter((name) => name !== lrt.id);
                      setRace({ ...race, lrts: next });
                    }}
                  />{" "}
                  {lrt.name}
                  {baked.has(lrt.id) ? <span className="tag"> included</span> : null}
                </span>
                <span>
                  {signed(lrt.price)}
                  {baked.has(lrt.id) && !checked ? ` · Refund ${marginal}` : checked && lrt.price !== 0 ? ` · ${marginal}` : ""}
                </span>
              </header>
              <p>{lrt.effect}</p>
              {blocked ? (
                <p id="wm-minefields" className="field-error">
                  War Monger cannot take this trait
                </p>
              ) : null}
              {forbidden
                .filter((error) => error.includes(lrt.id))
                .map((error) => (
                  <p key={error} className="field-error" role="alert">
                    {error}
                  </p>
                ))}
            </label>
          );
        })}
      </div>
    </>
  );
}

function HabPage({ editor }: { editor: Editor }) {
  const { race, setRace, errors, score, pending } = editor;
  const growth = gPrime(race.growth);
  const habitat = habGrowthTerm(race, score);
  return (
    <>
      <p className="hint">Shift steps by 10. Drag a band to move it. Arrow keys move; up widens and down narrows.</p>
      <div className="hab-list">
        {AXES.map((name, index) => (
          <HabAxis
            key={name}
            name={name}
            index={index}
            lo={race.lo[index] ?? 0}
            hi={race.hi[index] ?? 0}
            immune={race.imm[index] ?? false}
            errors={errorsMatching(errors, `axis ${index}`)}
            onRange={(lo, hi) => {
              const nextLo = copyAxis(race.lo);
              const nextHi = copyAxis(race.hi);
              nextLo[index] = lo;
              nextHi[index] = hi;
              setRace({ ...race, lo: nextLo, hi: nextHi });
            }}
            onImmune={(immune) => {
              const imm: Race["imm"] = [race.imm[0], race.imm[1], race.imm[2]];
              imm[index] = immune;
              setRace({ ...race, imm });
            }}
          />
        ))}
      </div>
      <ClampNumber
        label="Growth rate"
        value={race.growth}
        min={1}
        max={20}
        suffix="%"
        error={errorsMatching(errors, "growth")[0]}
        onChange={(growthRate) => setRace({ ...race, growth: growthRate })}
      />
      {race.prt === "HE" ? <p className="hint">plays at 2× = {race.growth * 2}%</p> : null}
      <p className="hint">
        H {pending ? "…" : score} · g′ {growth.gp} · Habitat and growth {signed(habitat)}
      </p>
    </>
  );
}

function HabAxis({
  name,
  lo,
  hi,
  immune,
  errors,
  onRange,
  onImmune,
}: {
  name: string;
  index: number;
  lo: number;
  hi: number;
  immune: boolean;
  errors: string[];
  onRange: (lo: number, hi: number) => void;
  onImmune: (immune: boolean) => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; lo: number; hi: number; width: number } | null>(null);
  const centre = axisCentre(lo, hi);
  const labelId = useId();

  function step(event: { shiftKey: boolean }, change: (lo: number, hi: number, step: number) => [number, number]) {
    const amount = event.shiftKey ? 10 : 1;
    const [nextLo, nextHi] = change(lo, hi, amount);
    onRange(nextLo, nextHi);
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    drag.current = { x: event.clientX, lo, hi, width: bounds.width };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const state = drag.current;
    if (!state || state.width <= 0) return;
    const clicks = Math.round(((event.clientX - state.x) / state.width) * 200);
    const [nextLo, nextHi] = moveBand(state.lo, state.hi, clicks);
    onRange(nextLo, nextHi);
  }

  return (
    <section className="hab-card" aria-labelledby={labelId}>
      <h3 id={labelId}>{name}</h3>
      <label className="check">
        <input type="checkbox" checked={immune} onChange={(event) => onImmune(event.target.checked)} /> Immune
      </label>
      {immune ? null : (
        <>
          <p className="hint">
            {lo}–{hi}, centre {centre}, width {hi - lo}
          </p>
          <div className="choice-row">
            <button type="button" onClick={(event) => step(event, (a, b, amount) => moveBand(a, b, -amount))}>
              Move {name} left
            </button>
            <button type="button" onClick={(event) => step(event, narrowBand)}>
              Narrow {name}
            </button>
            <button type="button" onClick={(event) => step(event, widenBand)}>
              Widen {name}
            </button>
            <button type="button" onClick={(event) => step(event, (a, b, amount) => moveBand(a, b, amount))}>
              Move {name} right
            </button>
          </div>
          <div
            ref={trackRef}
            className="hab-track"
            role="slider"
            tabIndex={0}
            aria-labelledby={labelId}
            aria-valuemin={0}
            aria-valuemax={200}
            aria-valuenow={centre}
            aria-valuetext={`${lo} to ${hi}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={() => {
              drag.current = null;
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowLeft") step(event, (a, b, amount) => moveBand(a, b, -amount));
              else if (event.key === "ArrowRight") step(event, (a, b, amount) => moveBand(a, b, amount));
              else if (event.key === "ArrowUp") step(event, widenBand);
              else if (event.key === "ArrowDown") step(event, narrowBand);
              else return;
              event.preventDefault();
            }}
          >
            <div className="hab-range" style={{ left: `${(lo / 200) * 100}%`, width: `${((hi - lo) / 200) * 100}%` }} />
            <div className="hab-centre" style={{ left: `${(centre / 200) * 100}%` }} />
          </div>
        </>
      )}
      {errors.map((error) => (
        <p key={error} className="field-error" role="alert">
          {error}
        </p>
      ))}
    </section>
  );
}

function EconomyPage({ editor }: { editor: Editor }) {
  const { race, setRace, errors } = editor;
  if (race.prt === "AR") {
    return (
      <ClampNumber
        label="AltRealityResources"
        value={race.ar_res}
        min={AR_RES_MIN}
        max={AR_RES_MAX}
        points={40 * (race.ar_res - 10)}
        error={errorsMatching(errors, "AltRealityResources")[0]}
        onChange={(ar_res) => setRace({ ...race, ar_res })}
      />
    );
  }
  return (
    <div className="lrt-list">
      {ECONOMY.map((spec) => (
        <ClampNumber
          key={spec.key}
          label={spec.label}
          value={race[spec.key]}
          min={spec.min}
          max={spec.max}
          points={economyPoints(race, spec.key)}
          error={errors.find((error) => error.startsWith(spec.label))}
          onChange={(value) => setRace({ ...race, [spec.key]: value })}
        />
      ))}
      <label className="econ-row">
        <span>
          <input
            type="checkbox"
            checked={race.ge}
            onChange={(event) => setRace({ ...race, ge: event.target.checked })}
          />{" "}
          Factories cost less germanium
        </span>
        <span>{race.ge ? "-60" : "0"}</span>
      </label>
    </div>
  );
}

function ResearchPage({ editor }: { editor: Editor }) {
  const { race, setRace, errors } = editor;
  const baseline = effectiveBaseline(race);
  const raise = expensiveBaselineRaise(race);
  let cheapCount = 0;
  let expensiveCount = 0;
  const schedule = TECH_FIELDS.map((field, index) => {
    const rate = race.rates[index] ?? 1;
    if (rate === 0) {
      cheapCount += 1;
      return { field, text: `Cheap #${cheapCount}`, points: -150 * cheapCount };
    }
    if (rate === 2) {
      expensiveCount += 1;
      return { field, text: `Expensive #${expensiveCount}`, points: 150 * expensiveCount };
    }
    return { field, text: "Normal", points: 0 };
  });
  return (
    <>
      <label className="econ-row">
        <span>
          <input
            type="checkbox"
            checked={race.exp_tech3}
            onChange={(event) => setRace(clampTechToBaseline({ ...race, exp_tech3: event.target.checked }))}
          />{" "}
          Expensive fields start at tech 3
        </span>
        <span>{signed(-raise)}</span>
      </label>
      {race.prt === "JoAT" ? (
        <p className="hint">Jack of All Trades raises an Expensive field to at least tech 4.</p>
      ) : null}
      <div className="research-list">
        {TECH_FIELDS.map((field, index) => {
          const base = baseline[index] ?? 0;
          const min = Math.max(TECH_MIN, base - TECH_RANGE);
          const max = Math.min(TECH_MAX, base + TECH_RANGE);
          const level = race.tech[index] ?? base;
          const fieldPoints = -techCurve(level - base);
          const rate = race.rates[index] ?? 1;
          return (
            <section key={field} className="research-card">
              <div className="research-top">
                <h3>{field}</h3>
                <span>{signed(fieldPoints)}</span>
              </div>
              <div className="segment" role="radiogroup" aria-label={`${field} research rate`}>
                {(
                  [
                    [0, "Cheap"],
                    [1, "Normal"],
                    [2, "Expensive"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={rate === value}
                    onClick={() => {
                      const rates = copyTech(race.rates);
                      rates[index] = value;
                      setRace(clampTechToBaseline({ ...race, rates }));
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <ClampNumber
                label={`${field} starting tech`}
                value={level}
                min={min}
                max={max}
                error={errors.find((error) => error.startsWith(`${field} tech`))}
                onChange={(next) => {
                  const tech = copyTech(race.tech);
                  tech[index] = next;
                  setRace({ ...race, tech });
                }}
              />
              <p className="hint">
                Baseline {base}. Allowed {min}–{max}.
              </p>
            </section>
          );
        })}
      </div>
      <section className="summary" aria-label="Research rate subtotal">
        <h3>Research rates {signed(tri(expensiveCount) - tri(cheapCount))}</h3>
        <ul>
          {schedule.map((row) => (
            <li key={row.field}>
              {row.field}: {row.text} {signed(row.points)}
            </li>
          ))}
        </ul>
      </section>
      {errors
        .filter((error) => error.includes("rate out of"))
        .map((error) => (
          <p key={error} className="field-error" role="alert">
            {error}
          </p>
        ))}
    </>
  );
}

function ReviewPage({ editor }: { editor: Editor }) {
  const { race, setRace, errors, rows, points, bought } = editor;
  const blocked = race.prt === "AR" && (race.handicap_use === "Mines" || race.handicap_use === "Factories" || race.handicap_use === "Defenses");
  return (
    <>
      <table className="breakdown">
        <thead>
          <tr>
            <th>Term</th>
            <th>Points</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label}>
              <td>{row.label}</td>
              <td>{signed(row.points)}</td>
            </tr>
          ))}
          <tr>
            <td>Balance</td>
            <td>{points}</td>
          </tr>
        </tbody>
      </table>
      {errors.length > 0 ? (
        <ul className="error-list">
          {errors.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      ) : (
        <p className="hint">No validation errors. This race can be saved.</p>
      )}
      {points > 50 ? <p className="balance-note">Points above 50 are lost. Handicap uses 50.</p> : null}
      <label>
        Handicap use
        <select
          value={race.handicap_use}
          onChange={(event) => setRace({ ...race, handicap_use: event.target.value as HandicapUse })}
        >
          {HANDICAP_USES.map((use) => (
            <option key={use} value={use}>
              {use}
            </option>
          ))}
        </select>
      </label>
      <p className="hint">
        {bought.points} points on {bought.use}: {bought.result}
      </p>
      {blocked ? <p className="hint">Alternate Reality has no mines, factories, or defenses. These points buy surface minerals.</p> : null}
    </>
  );
}

function ClampNumber({
  label,
  value,
  min,
  max,
  onChange,
  points,
  error,
  suffix,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  points?: number;
  error: string | undefined;
  suffix?: string;
}) {
  const [text, setText] = useState(String(value));
  const errorId = useId();
  useEffect(() => setText(String(value)), [value]);

  function commit(nextText: string) {
    const parsed = Number(nextText);
    const next = Number.isInteger(parsed) ? Math.min(max, Math.max(min, parsed)) : value;
    setText(String(next));
    onChange(next);
  }

  return (
    <div className="wizard-field">
      <span>{label}</span>
      <div className="stepper">
        <button type="button" aria-label={`Decrease ${label}`} onClick={() => onChange(Math.max(min, value - 1))}>
          −
        </button>
        <input
          inputMode="numeric"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          value={text}
          onChange={(event) => {
            const nextText = event.target.value;
            setText(nextText);
            const parsed = Number(nextText);
            if (Number.isInteger(parsed) && parsed >= min && parsed <= max) onChange(parsed);
          }}
          onBlur={() => commit(text)}
          onKeyDown={(event) => {
            if (event.key === "Enter") commit(text);
          }}
        />
        <button type="button" aria-label={`Increase ${label}`} onClick={() => onChange(Math.min(max, value + 1))}>
          +
        </button>
        {suffix ? <span>{suffix}</span> : null}
        {points !== undefined ? <span>{signed(points)}</span> : null}
      </div>
      {error ? (
        <p id={errorId} className="field-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
