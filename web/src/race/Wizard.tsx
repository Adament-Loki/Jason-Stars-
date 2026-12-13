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
  RACE_ICON_COUNT,
  defaultRace,
  effectiveBaseline,
  raceFromJson,
  habitableIn,
  habitability,
  handicap,
  raceIconId,
  raceToJson,
  terms,
  validate,
  type Axis3,
  type EconKey,
  type Handicap,
  type HandicapUse,
  type PrtId,
  type Race,
  type Tech6,
} from "@jason-stars/engine/race";
import { decryptRaceFile, encryptRaceFile, isEncryptedRaceFile } from "./race-crypto";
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
const AXIS_COLORS = ["#4c6fff", "#d03030", "#2f9e3a"] as const;
const FACTORY_KEYS = ["fout", "fcost"] as const satisfies readonly EconKey[];
const MINE_KEYS = ["mout", "mcost"] as const satisfies readonly EconKey[];
const COLONIST_KEYS = ["col", "fop", "mop"] as const satisfies readonly EconKey[];

const RACE_ICON_IDS = Array.from({ length: RACE_ICON_COUNT }, (_, index) => raceIconId(index));

function portraitUrl(id: string, size?: 128): string {
  return `/images/races/portraits/${size ? `${size}/` : ""}${id}.png`;
}

function sigilUrl(id: string, size?: 128 | 32 | 16): string {
  return `/images/races/sigils/${size ? `${size}/` : ""}${id}.png`;
}

const STORAGE_KEY = "jason-stars.race";
const NAME_LIMIT = 32;
const habCache = new Map<string, number>();

type Editor = {
  race: Race;
  setRace: (race: Race) => void;
  errors: string[];
  score: number;
  points: number;
  bought: Handicap;
};

function pricedRace(race: Race): Race {
  return race.exp_tech3 ? { ...race, exp_tech3: false } : race;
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

/** Band a new race starts with. Toggling Immune puts this axis back on it. */
const HAB_LO = 40;
const HAB_HI = 160;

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

function clipName(value: string): string {
  return value.slice(0, NAME_LIMIT);
}

function nameLimitErrors(race: Race): string[] {
  const errors: string[] = [];
  if (race.name.length > NAME_LIMIT) errors.push("Name is longer than 32 characters");
  if (race.plural.length > NAME_LIMIT) errors.push("Plural name is longer than 32 characters");
  return errors;
}

export function RaceWizard({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const [race, setRace] = useState(() => defaultRace("JoAT"));
  const [page, setPage] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [fileError, setFileError] = useState<string | null>(null);
  const { score, pending } = useHabScore(race);
  const scored = useMemo(() => pricedRace(race), [race]);
  const points = useMemo(
    () => terms(scored, score).reduce((sum, row) => sum + row.points, 0),
    [scored, score],
  );
  const errors = useMemo(() => validate(scored, points), [scored, points]);
  const bought = useMemo(() => handicap(scored, points), [scored, points]);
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
  }

  async function openRaceFile(file: File) {
    setFileError(null);
    let text: string;
    try {
      text = await file.text();
    } catch {
      setFileError("This file could not be read.");
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      setFileError("This file is not a race file.");
      return;
    }
    try {
      let payload = parsed;
      if (isEncryptedRaceFile(parsed)) {
        const plain = await decryptRaceFile(parsed, password);
        try {
          payload = JSON.parse(plain);
        } catch {
          setFileError("This file is not a race file.");
          return;
        }
      }
      setRace(raceFromJson(payload));
      setPage(0);
      setNotice(null);
    } catch (error) {
      setFileError(error instanceof Error && error.message ? error.message : "This file could not be opened.");
    }
  }

  async function finish() {
    const saved = pricedRace(race);
    const blocked = [...nameLimitErrors(saved), ...validate(saved)];
    if (blocked.length > 0) {
      setNotice(blocked[0] ?? "This race cannot be saved.");
      return;
    }
    const json = JSON.stringify(raceToJson(saved), null, 2);
    localStorage.setItem(STORAGE_KEY, json);
    let body = json;
    if (password.trim()) {
      try {
        body = await encryptRaceFile(json, password);
      } catch {
        setNotice("The race file could not be encrypted.");
        return;
      }
    }
    const blob = new Blob([body], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${race.name.replace(/[^\w.-]+/g, "-") || "race"}.race.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    onClose();
  }

  const editor: Editor = { race, setRace, errors, score, points, bought };

  return (
    <dialog
      ref={dialogRef}
      className="race-wizard"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="wizard-shell">
        <div className="wizard-main">
          <header className="wizard-head">
            <div className="wizard-title">
              <div>
                <p className="eyebrow">Custom Race Wizard</p>
                <p className="wizard-race-name">{race.name.trim() ? race.name : "Unnamed race"}</p>
                <h2 id={titleId}>{pageTitle}</h2>
              </div>
              <div className="wizard-tools">
                <button type="button" className="secondary" onClick={onClose}>
                  Close
                </button>
                <div className="race-points" aria-live="polite" aria-busy={pending}>
                  <span>Race Points</span>
                  <strong>{points}</strong>
                </div>
              </div>
            </div>
            <ol className="steps">
              {PAGES.map((label, index) => (
                <li key={label}>
                  <button
                    type="button"
                    aria-current={index === page ? "step" : undefined}
                    onClick={() => setPage(index)}
                  >
                    {index + 1}. {label}
                  </button>
                </li>
              ))}
            </ol>
          </header>
          <div className="wizard-page" ref={pageRef}>
            {notice ? (
              <p className="wizard-notice" role="status">
                {notice}
              </p>
            ) : null}
            {page === 0 ? (
              <IdentityPage
                editor={editor}
                onPrt={applyPrt}
                password={password}
                onPassword={setPassword}
                fileError={fileError}
                onOpenFile={(file) => void openRaceFile(file)}
              />
            ) : null}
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
                <button type="button" disabled={errors.length > 0 || nameLimitErrors(race).length > 0 || pending} onClick={() => void finish()}>
                  Finish
                </button>
              )}
            </div>
          </footer>
        </div>
      </div>
    </dialog>
  );
}

function IdentityPage({
  editor,
  onPrt,
  password,
  onPassword,
  fileError,
  onOpenFile,
}: {
  editor: Editor;
  onPrt: (prt: PrtId) => void;
  password: string;
  onPassword: (password: string) => void;
  fileError: string | null;
  onOpenFile: (file: File) => void;
}) {
  const { race, setRace } = editor;
  const fileRef = useRef<HTMLInputElement>(null);
  const def = PRTS_BY_ID[race.prt];
  const nameError = race.name.length > NAME_LIMIT ? "Name is longer than 32 characters" : undefined;
  const pluralError = race.plural.length > NAME_LIMIT ? "Plural name is longer than 32 characters" : undefined;
  return (
    <>
      <fieldset className="group">
        <legend>Race</legend>
        <div className="wizard-grid">
          <label className="name-field">
            <span>Name</span>
            <span className="name-count" aria-hidden="true">
              {race.name.length}/{NAME_LIMIT}
            </span>
            <input
              value={race.name}
              maxLength={NAME_LIMIT}
              aria-invalid={Boolean(nameError)}
              onChange={(event) => setRace({ ...race, name: clipName(event.target.value) })}
            />
          </label>
          <label className="name-field">
            <span>Plural name</span>
            <span className="name-count" aria-hidden="true">
              {race.plural.length}/{NAME_LIMIT}
            </span>
            <input
              value={race.plural}
              maxLength={NAME_LIMIT}
              aria-invalid={Boolean(pluralError)}
              onChange={(event) => setRace({ ...race, plural: clipName(event.target.value) })}
            />
          </label>
        </div>
        {nameError ? (
          <p className="field-error" role="alert">
            {nameError}
          </p>
        ) : null}
        {pluralError ? (
          <p className="field-error" role="alert">
            {pluralError}
          </p>
        ) : null}
        <div className="race-file">
          <label>
            Race file password
            <input
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => onPassword(event.target.value)}
            />
          </label>
          <button type="button" className="secondary" onClick={() => fileRef.current?.click()}>
            Open
          </button>
          <input
            ref={fileRef}
            className="race-file-input"
            type="file"
            accept="application/json,.json"
            aria-label="Open a race file"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) onOpenFile(file);
            }}
          />
        </div>
        <p className="hint">Optional. A password encrypts the downloaded race file. Leave it blank to save plain JSON. To open an encrypted file, enter its password first.</p>
        {fileError ? (
          <p className="field-error" role="alert">
            {fileError}
          </p>
        ) : null}
        <div className="icon-picker">
          <div>
            <p className="hint">Portrait</p>
            <div className="icon-row portraits" role="radiogroup" aria-label="Portrait">
              {RACE_ICON_IDS.map((id, index) => {
                const selected = id === raceIconId(race.icon);
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={`Portrait ${index + 1}`}
                    aria-pressed={selected}
                    onClick={() => setRace({ ...race, icon: index })}
                  >
                    <img src={portraitUrl(id)} srcSet={`${portraitUrl(id, 128)} 2x`} alt="" width={56} height={56} />
                    <span className="portrait-num" aria-hidden="true">
                      {index + 1}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <p className="hint">Sigil</p>
            <div className="icon-row sigils" role="radiogroup" aria-label="Sigil">
              {RACE_ICON_IDS.map((id, index) => {
                const selected = id === raceIconId(race.icon);
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={`Sigil ${index + 1}`}
                    aria-pressed={selected}
                    onClick={() => setRace({ ...race, icon: index })}
                  >
                    <img src={sigilUrl(id, 32)} alt="" width={32} height={32} />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </fieldset>
      <div className="choice-row" role="radiogroup" aria-label="Primary racial trait">
        {PRTS.map((id) => (
          <label key={id} className="choice" onClick={() => onPrt(id)}>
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
        <p className="hint">Baked traits start checked.</p>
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
            <li key={ability.name}>{ability.name}</li>
          ))}
        </ul>
      </section>
    </>
  );
}

function LrtPage({ editor }: { editor: Editor }) {
  const { race, setRace, errors } = editor;
  const duplicate = errorsMatching(errors, "unknown or duplicate LRT");
  const forbidden = errors.filter((error) => error.includes("cannot take"));
  const [notedId, setNotedId] = useState<string | null>(null);
  const noted = LRTS.find((lrt) => lrt.id === notedId) ?? null;
  return (
    <>
      {duplicate.map((error) => (
        <p key={error} className="field-error" role="alert">
          {error}
        </p>
      ))}
      <div
        className="lrt-stage"
        onMouseLeave={(event) => {
          const next = event.relatedTarget;
          if (next instanceof Node && event.currentTarget.contains(next)) return;
          const focused = document.activeElement;
          if (focused instanceof Node && event.currentTarget.contains(focused)) return;
          setNotedId(null);
        }}
        onBlur={(event) => {
          const next = event.relatedTarget;
          if (next instanceof Node && event.currentTarget.contains(next)) return;
          setNotedId(null);
        }}
      >
        <div className="lrt-list">
          {LRTS.map((lrt) => {
            const checked = race.lrts.includes(lrt.id);
            const blocked = race.prt === "WM" && lrt.id === "AdvancedMinefields";
            const reasonId = blocked ? "wm-minefields" : undefined;
            return (
              <label
                key={lrt.id}
                className={notedId === lrt.id ? "lrt-check is-noted" : "lrt-check"}
                onMouseEnter={() => setNotedId(lrt.id)}
                onFocus={() => setNotedId(lrt.id)}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={blocked && !checked}
                  aria-describedby={
                    [notedId === lrt.id ? `lrt-note-${lrt.id}` : null, reasonId].filter(Boolean).join(" ") || undefined
                  }
                  onChange={(event) => {
                    const next = event.target.checked
                      ? [...race.lrts, lrt.id]
                      : race.lrts.filter((name) => name !== lrt.id);
                    setRace({ ...race, lrts: next });
                    setNotedId(lrt.id);
                  }}
                />
                {lrt.name}
                {blocked ? (
                  <span id="wm-minefields" className="field-error">
                    War Monger cannot take this trait
                  </span>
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
        {noted ? (
          <aside className="lrt-note" id={`lrt-note-${noted.id}`} aria-live="polite">
            <h3>{noted.name}</h3>
            <p>{pointCost(noted.price)}</p>
            <p>{noted.effect}</p>
          </aside>
        ) : null}
      </div>
    </>
  );
}

function pointCost(price: number): string {
  if (price > 0) return `Costs ${price} points.`;
  if (price < 0) return `Worth ${Math.abs(price)} points.`;
  return "No point cost.";
}

function HabPage({ editor }: { editor: Editor }) {
  const { race, setRace, errors, score } = editor;
  const odds = habitableIn(score);
  return (
    <>
      <div className="hab-list">
        {AXES.map((name, index) => (
          <HabAxis
            key={name}
            name={name}
            color={AXIS_COLORS[index] ?? AXIS_COLORS[0]}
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
              const nextLo = copyAxis(race.lo);
              const nextHi = copyAxis(race.hi);
              nextLo[index] = HAB_LO;
              nextHi[index] = HAB_HI;
              setRace({ ...race, imm, lo: nextLo, hi: nextHi });
            }}
          />
        ))}
      </div>
      <ClampNumber
        label="Maximum colonist growth rate per year"
        value={race.growth}
        min={1}
        max={20}
        suffix="%"
        error={errorsMatching(errors, "growth")[0]}
        onChange={(growthRate) => setRace({ ...race, growth: growthRate })}
      />
      <p className="hab-odds">
        {odds === 1
          ? "All planets will be habitable by you."
          : odds > 0
            ? `1 in ${odds} planets will be habitable to your race.`
            : "No planets will be habitable to your race."}
      </p>
    </>
  );
}

function HabAxis({
  name,
  color,
  lo,
  hi,
  immune,
  errors,
  onRange,
  onImmune,
}: {
  name: string;
  color: string;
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
    <div className="hab-row">
      <span id={labelId} className="hab-name">
        {name}
      </span>
      <label className="check">
        <input type="checkbox" checked={immune} onChange={(event) => onImmune(event.target.checked)} /> Immune
      </label>
      {immune ? (
        <span className="hab-readout">Immune</span>
      ) : (
        <>
          <button type="button" aria-label={`Narrow ${name}`} onClick={(event) => step(event, narrowBand)}>
            «
          </button>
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
            <div
              className="hab-range"
              style={{
                left: `${(lo / 200) * 100}%`,
                width: `${((hi - lo) / 200) * 100}%`,
                background: color,
                borderColor: color,
              }}
            />
            <div className="hab-centre" style={{ left: `${(centre / 200) * 100}%` }} />
          </div>
          <button type="button" aria-label={`Widen ${name}`} onClick={(event) => step(event, widenBand)}>
            »
          </button>
          <span className="hab-readout">
            {lo} to {hi}
          </span>
        </>
      )}
      {errors.map((error) => (
        <p key={error} className="field-error" role="alert">
          {error}
        </p>
      ))}
    </div>
  );
}

function econByKey(key: EconKey) {
  const spec = ECONOMY.find((row) => row.key === key);
  if (!spec) throw new Error(`missing economy field ${key}`);
  return spec;
}

function EconomyFields({
  editor,
  keys,
}: {
  editor: Editor;
  keys: readonly EconKey[];
}) {
  const { race, setRace, errors } = editor;
  return (
    <>
      {keys.map((key) => {
        const spec = econByKey(key);
        return (
          <ClampNumber
            key={spec.key}
            label={spec.label}
            value={race[spec.key]}
            min={spec.min}
            max={spec.max}
            error={errors.find((error) => error.startsWith(spec.label))}
            onChange={(value) => setRace({ ...race, [spec.key]: value })}
          />
        );
      })}
    </>
  );
}

function EconomyPage({ editor }: { editor: Editor }) {
  const { race, setRace, errors } = editor;
  if (race.prt === "AR") {
    return (
      <ClampNumber
        label="Colonists per resource"
        value={race.ar_res}
        min={AR_RES_MIN}
        max={AR_RES_MAX}
        suffix="×100"
        error={errorsMatching(errors, "AltRealityResources")[0]}
        onChange={(ar_res) => setRace({ ...race, ar_res })}
      />
    );
  }
  return (
    <div className="econ-groups">
      <fieldset className="group">
        <legend>Factories</legend>
        <EconomyFields editor={editor} keys={FACTORY_KEYS} />
        <label className="check">
          <input
            type="checkbox"
            checked={race.ge}
            onChange={(event) => setRace({ ...race, ge: event.target.checked })}
          />
          Factories cost less germanium
        </label>
      </fieldset>
      <fieldset className="group">
        <legend>Mines</legend>
        <EconomyFields editor={editor} keys={MINE_KEYS} />
      </fieldset>
      <fieldset className="group">
        <legend>Colonists</legend>
        <EconomyFields editor={editor} keys={COLONIST_KEYS} />
      </fieldset>
    </div>
  );
}

const RESEARCH_RATES = [
  [0, "Cheap"],
  [1, "Normal"],
  [2, "Expensive"],
] as const;

function ResearchPage({ editor }: { editor: Editor }) {
  return (
    <>
      <p className="hint">Cheap −50% cost, Expensive +75% cost. Start level stays within 3 of the baseline.</p>
      <p className="hint">Miniaturization and Planetary/Orbital start at 0 with the Normal cost factor. They are not priced on this step.</p>
      <div className="wizard-research" role="table" aria-label="Research fields">
        <div className="wizard-research-head" role="row">
          <div role="columnheader">Field</div>
          <div role="columnheader">Research cost</div>
          <div role="columnheader">Start level</div>
          <div role="columnheader">Allowed</div>
        </div>
        {TECH_FIELDS.map((field, index) => (
          <ResearchField key={field} field={field} index={index} editor={editor} />
        ))}
      </div>
    </>
  );
}

function ResearchField({
  field,
  index,
  editor,
}: {
  field: (typeof TECH_FIELDS)[number];
  index: number;
  editor: Editor;
}) {
  const { race, setRace, errors } = editor;
  const errorId = useId();
  const baseline = effectiveBaseline(race);
  const base = baseline[index] ?? 0;
  const min = Math.max(TECH_MIN, base - TECH_RANGE);
  const max = Math.min(TECH_MAX, base + TECH_RANGE);
  const level = race.tech[index] ?? base;
  const rate = race.rates[index] ?? 1;
  const techError = errors.find((error) => error.startsWith(`${field} tech`));
  const rateError = errors.find((error) => error.startsWith(`${field} rate`));
  const rowErrors = [techError, rateError].filter((error): error is string => error !== undefined);
  return (
    <div role="rowgroup">
      <div className="wizard-research-row" role="row">
        <div className="wizard-research-name" role="rowheader">
          {field}
        </div>
        <div className="wizard-research-cost" role="cell">
          <div className="wizard-research-rate" role="radiogroup" aria-label={`${field} research rate`}>
            {RESEARCH_RATES.map(([value, label]) => (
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
        </div>
        <div className="wizard-research-level" role="cell">
          <ClampNumber
            compact
            labelHidden
            omitError
            errorId={errorId}
            label={`${field} starting tech level`}
            value={level}
            min={min}
            max={max}
            error={techError}
            onChange={(next) => {
              const tech = copyTech(race.tech);
              tech[index] = next;
              setRace({ ...race, tech });
            }}
          />
        </div>
        <div className="wizard-research-allowed" role="cell">
          <span className="wizard-research-range">{`${min}\u2013${max}`}</span>
        </div>
      </div>
      {rowErrors.length > 0 ? (
        <div className="wizard-research-error" role="row">
          <div role="cell">
            {rowErrors.map((error) => (
              <p key={error} id={error === techError ? errorId : undefined} className="field-error" role="alert">
                {error}
              </p>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ReviewPage({ editor }: { editor: Editor }) {
  const { race, setRace, errors, points, bought } = editor;
  const blocked = race.prt === "AR" && (race.handicap_use === "Mines" || race.handicap_use === "Factories" || race.handicap_use === "Defenses");
  return (
    <>
      <p className="review-total">Race Points {points}</p>
      {errors.length > 0 ? (
        <ul className="error-list">
          {errors.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      ) : (
        <p className="hint">No validation errors. This race can be saved.</p>
      )}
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
  error,
  suffix,
  compact,
  labelHidden,
  omitError,
  errorId: errorIdProp,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  error: string | undefined;
  suffix?: string;
  compact?: boolean;
  labelHidden?: boolean;
  omitError?: boolean;
  errorId?: string;
}) {
  const [text, setText] = useState(String(value));
  const shown = useRef(value);
  const generatedErrorId = useId();
  const errorId = errorIdProp ?? generatedErrorId;
  const labelId = useId();
  useEffect(() => {
    shown.current = value;
    setText(String(value));
  }, [value]);

  function commit(nextText: string) {
    const parsed = Number(nextText);
    const next = Number.isInteger(parsed) ? Math.min(max, Math.max(min, parsed)) : value;
    shown.current = next;
    setText(String(next));
    onChange(next);
  }

  function bump(delta: number) {
    const next = Math.min(max, Math.max(min, shown.current + delta));
    shown.current = next;
    setText(String(next));
    onChange(next);
  }

  return (
    <div className="wizard-field">
      <span id={labelHidden ? labelId : undefined} className={labelHidden ? "sr-only" : undefined}>
        {label}
      </span>
      <div className={compact ? "stepper stepper-sm" : "stepper"}>
        <button type="button" aria-label={`Decrease ${label}`} onClick={() => bump(-1)}>
          −
        </button>
        <input
          inputMode="numeric"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          aria-labelledby={labelHidden ? labelId : undefined}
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
        <button type="button" aria-label={`Increase ${label}`} onClick={() => bump(1)}>
          +
        </button>
        {suffix ? <span>{suffix}</span> : null}
      </div>
      {error && !omitError ? (
        <p id={errorId} className="field-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
