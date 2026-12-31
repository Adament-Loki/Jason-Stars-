import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from "react";
import {
  AR_RES_MAX,
  AR_RES_MIN,
  ECONOMY,
  HANDICAP_USES,
  LRTS,
  PRTS,
  PRTS_BY_ID,
  RESEARCH_FIELDS,
  TECH_FIELDS,
  axisCentre,
  RACE_NAME_MAX_LENGTH,
  defaultRace,
  raceFromJson,
  habitableIn,
  habitability,
  handicap,
  raceIconId,
  racePortraitIndex,
  raceSigilIndex,
  researchFieldLevel,
  researchFieldRate,
  sigilId,
  startLevelRange,
  terms,
  validate,
  withResearchLevel,
  withResearchRate,
  type Axis3,
  type EconKey,
  type Handicap,
  type HandicapUse,
  type PrtId,
  type Race,
} from "@jason-stars/engine/race";
import { arResourcePointChange, economyPointChange, pointChangeLabel } from "./economy-cost";
import { PopulationGraph } from "./PopulationGraph";
import { PortraitPicker } from "./PortraitPicker";
import { SigilPicker } from "./SigilPicker";
import { classifyRaceFile, isLockedRaceFile, lockRaceFile, openRaceDocument, unlockRaceFile, writeUnlockedRaceFile, type LockedRaceFile } from "./race-file";
import { DAMAGED_RACE_FILE, WRONG_RACE_PASSWORD } from "./race-crypto";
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

function portraitUrl(id: string, size?: 128): string {
  return `/images/races/portraits/${size ? `${size}/` : ""}${id}.png`;
}

function sigilUrl(id: string, size?: 128 | 32 | 16): string {
  return `/images/races/sigils/${size ? `${size}/` : ""}${id}.png`;
}

const STORAGE_KEY = "jason-stars.race";
const PASSWORD_TRIES = 5;
const PASSWORD_HINT =
  "Locked race files are encrypted. Without the password they cannot be opened or edited. A forgotten password cannot be recovered.";
const habCache = new Map<string, number>();

type UnlockState = { file: LockedRaceFile; tries: number; error: string | null };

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

function clampResearchLevels(race: Race): Race {
  let next = race;
  for (let index = 0; index < RESEARCH_FIELDS.length; index += 1) {
    const range = startLevelRange(next, index);
    const level = researchFieldLevel(next, index);
    const clamped = Math.min(range.max, Math.max(range.min, level));
    if (clamped !== level) next = withResearchLevel(next, index, clamped);
  }
  return next;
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

export function RaceWizard({
  onClose,
  initial,
  onFinish,
}: {
  onClose: () => void;
  initial?: unknown;
  onFinish?: (envelope: unknown) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const [race, setRace] = useState(() => defaultRace("JoAT"));
  const [page, setPage] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [filePassword, setFilePassword] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [unlock, setUnlock] = useState<UnlockState | null>(null);
  const [unlockBusy, setUnlockBusy] = useState(false);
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

  useEffect(() => {
    if (initial !== undefined) openParsed(initial);
  }, []);

  function applyPrt(next: PrtId) {
    const fresh = defaultRace(next);
    fresh.name = race.name;
    fresh.plural = race.plural;
    fresh.portrait = race.portrait;
    fresh.sigil = race.sigil;
    fresh.icon = race.portrait;
    setRace(fresh);
  }

  function openParsed(parsed: unknown) {
    const kind = classifyRaceFile(parsed);
    if (kind === "damaged") {
      setFileError(DAMAGED_RACE_FILE);
      return;
    }
    if (kind === "locked" && isLockedRaceFile(parsed)) {
      setUnlock({ file: parsed, tries: 0, error: null });
      setFileError(null);
      return;
    }
    try {
      const opened = openRaceDocument(parsed);
      setRace(opened.race);
      setPage(0);
      setNotice(opened.notice);
      setFileError(null);
    } catch (error) {
      setFileError(error instanceof Error && error.message ? error.message : "This file is not a race file.");
    }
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
    try {
      openParsed(JSON.parse(text));
    } catch {
      setFileError("This file is not a race file.");
    }
  }

  function loadLastSaved() {
    setFileError(null);
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      setFileError("No saved race file.");
      return;
    }
    try {
      openParsed(JSON.parse(raw));
    } catch {
      setFileError("This file is not a race file.");
    }
  }

  async function submitUnlock(entered: string) {
    if (!unlock || unlockBusy) return;
    setUnlockBusy(true);
    try {
      const plain = await unlockRaceFile(unlock.file, entered);
      let parsed: unknown;
      try {
        parsed = JSON.parse(plain);
      } catch {
        setUnlock(null);
        setFileError(DAMAGED_RACE_FILE);
        return;
      }
      setRace(raceFromJson(parsed));
      setFilePassword(entered);
      setUnlock(null);
      setPage(0);
      setNotice(null);
      setFileError(null);
    } catch (error) {
      const message = error instanceof Error && error.message ? error.message : DAMAGED_RACE_FILE;
      if (message === WRONG_RACE_PASSWORD) {
        const tries = unlock.tries + 1;
        if (tries >= PASSWORD_TRIES) {
          setUnlock(null);
          setFileError(WRONG_RACE_PASSWORD);
          return;
        }
        setUnlock({ ...unlock, tries, error: WRONG_RACE_PASSWORD });
        return;
      }
      setUnlock({ ...unlock, error: message });
    } finally {
      setUnlockBusy(false);
    }
  }

  async function finish() {
    const saved = pricedRace(race);
    const blocked = validate(saved);
    if (blocked.length > 0) {
      setNotice(blocked[0] ?? "This race cannot be saved.");
      return;
    }
    let body: string;
    try {
      body = filePassword
        ? JSON.stringify(await lockRaceFile(saved, filePassword), null, 2)
        : JSON.stringify(writeUnlockedRaceFile(saved), null, 2);
    } catch {
      setNotice("The race file could not be saved.");
      return;
    }
    localStorage.setItem(STORAGE_KEY, body);
    if (onFinish) onFinish(JSON.parse(body) as unknown);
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
                <div className="wizard-kicker">
                  <p className="eyebrow">Custom Race Wizard</p>
                  <p className="wizard-race-name">{race.name}</p>
                  <p className="wizard-handicap">Handicap {Math.max(0, points)}</p>
                </div>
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
                passwordSet={filePassword !== null}
                onPasswordSet={setFilePassword}
                onPasswordRemove={() => setFilePassword(null)}
                fileError={fileError}
                onOpenFile={(file) => void openRaceFile(file)}
                onLoadSaved={loadLastSaved}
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
                <button type="button" disabled={errors.length > 0 || pending} onClick={() => void finish()}>
                  Finish
                </button>
              )}
            </div>
          </footer>
        </div>
      </div>
      {unlock ? (
        <UnlockDialog
          file={unlock.file}
          error={unlock.error}
          busy={unlockBusy}
          onCancel={() => setUnlock(null)}
          onSubmit={(entered) => void submitUnlock(entered)}
        />
      ) : null}
    </dialog>
  );
}

function IdentityPage({
  editor,
  onPrt,
  passwordSet,
  onPasswordSet,
  onPasswordRemove,
  fileError,
  onOpenFile,
  onLoadSaved,
}: {
  editor: Editor;
  onPrt: (prt: PrtId) => void;
  passwordSet: boolean;
  onPasswordSet: (password: string) => void;
  onPasswordRemove: () => void;
  fileError: string | null;
  onOpenFile: (file: File) => void;
  onLoadSaved: () => void;
}) {
  const { race, setRace, errors } = editor;
  const fileRef = useRef<HTMLInputElement>(null);
  const [portraitOpen, setPortraitOpen] = useState(false);
  const [sigilOpen, setSigilOpen] = useState(false);
  const def = PRTS_BY_ID[race.prt];
  const portrait = racePortraitIndex(race.portrait);
  const sigil = raceSigilIndex(race.sigil, race.portrait);
  const portraitId = raceIconId(portrait);
  const nameError = errors.find((error) => error.startsWith("name longer than "));
  const pluralError = errors.find((error) => error.startsWith("plural longer than "));
  return (
    <>
      <fieldset className="group">
        <legend>Race</legend>
        <div className="wizard-grid">
          <label className="name-field">
            <span>Name</span>
            <span className="name-count" aria-hidden="true">
              {race.name.length}/{RACE_NAME_MAX_LENGTH}
            </span>
            <input
              value={race.name}
              maxLength={RACE_NAME_MAX_LENGTH}
              aria-invalid={Boolean(nameError)}
              onChange={(event) => setRace({ ...race, name: event.target.value })}
            />
          </label>
          <label className="name-field">
            <span>Plural name</span>
            <span className="name-count" aria-hidden="true">
              {race.plural.length}/{RACE_NAME_MAX_LENGTH}
            </span>
            <input
              value={race.plural}
              maxLength={RACE_NAME_MAX_LENGTH}
              aria-invalid={Boolean(pluralError)}
              onChange={(event) => setRace({ ...race, plural: event.target.value })}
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
        <div className="identity-summary">
          <img
            className="identity-portrait"
            src={portraitUrl(portraitId, 128)}
            alt={`Portrait ${portrait + 1}`}
            width={96}
            height={96}
          />
          <img
            className="identity-sigil"
            src={sigilUrl(sigilId(sigil), 128)}
            alt={race.sigil === null ? "Sigil: matches portrait" : `Sigil ${sigil + 1}`}
            width={64}
            height={64}
          />
          <div className="identity-captions">
            <p>Portrait {portrait + 1}</p>
            <p>{race.sigil === null ? "Sigil: matches portrait" : `Sigil ${sigil + 1}`}</p>
          </div>
        </div>
        <div className="identity-actions">
          <button type="button" onClick={() => setPortraitOpen(true)}>
            Select race portrait
          </button>
          <button type="button" onClick={() => setSigilOpen(true)}>
            Choose sigil
          </button>
          {race.sigil !== null ? (
            <button type="button" className="secondary" onClick={() => setRace({ ...race, sigil: null })}>
              Reset to portrait
            </button>
          ) : null}
        </div>
        <div className="identity-actions">
          <button type="button" className="secondary" onClick={() => fileRef.current?.click()}>
            Open race file…
          </button>
          <button type="button" className="secondary" onClick={onLoadSaved}>
            Load last saved
          </button>
          <input
            ref={fileRef}
            className="race-file-input"
            type="file"
            accept=".race.json"
            aria-label="Open race file"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) onOpenFile(file);
            }}
          />
        </div>
        {fileError ? (
          <p className="field-error" role="alert">
            {fileError}
          </p>
        ) : null}
      </fieldset>
      <PasswordFields passwordSet={passwordSet} onSet={onPasswordSet} onRemove={onPasswordRemove} />
      {portraitOpen ? (
        <PortraitPicker
          selected={race.portrait}
          onChoose={(index) => {
            setRace({ ...race, portrait: index, icon: index });
            setPortraitOpen(false);
          }}
          onCancel={() => setPortraitOpen(false)}
        />
      ) : null}
      {sigilOpen ? (
        <SigilPicker
          selected={race.sigil}
          onChoose={(index) => {
            setRace({ ...race, sigil: index });
            setSigilOpen(false);
          }}
          onCancel={() => setSigilOpen(false)}
        />
      ) : null}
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

function PasswordFields({
  passwordSet,
  onSet,
  onRemove,
}: {
  passwordSet: boolean;
  onSet: (password: string) => void;
  onRemove: () => void;
}) {
  const [changing, setChanging] = useState(false);
  const [draft, setDraft] = useState("");
  const [confirm, setConfirm] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const showForm = !passwordSet || changing;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft.length === 0) {
      setFormError("Enter a password.");
      return;
    }
    if (draft !== confirm) {
      setFormError("Passwords do not match.");
      return;
    }
    onSet(draft);
    setDraft("");
    setConfirm("");
    setFormError(null);
    setChanging(false);
  }

  return (
    <fieldset className="group">
      <legend>Race file password</legend>
      <p className="hint">{PASSWORD_HINT}</p>
      {showForm ? (
        <form onSubmit={submit}>
          <div className="wizard-grid">
            <label>
              Password
              <input
                type="password"
                autoComplete="new-password"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
              />
            </label>
            <label>
              Confirm password
              <input
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
              />
            </label>
          </div>
          <div className="identity-actions">
            <button type="submit">{passwordSet ? "Change" : "Set password"}</button>
            {passwordSet ? (
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  setChanging(false);
                  setDraft("");
                  setConfirm("");
                  setFormError(null);
                }}
              >
                Cancel
              </button>
            ) : null}
          </div>
        </form>
      ) : (
        <div className="identity-actions">
          <button type="button" onClick={() => setChanging(true)}>
            Change
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              onRemove();
              setChanging(false);
              setDraft("");
              setConfirm("");
              setFormError(null);
            }}
          >
            Remove
          </button>
        </div>
      )}
      {formError ? (
        <p className="field-error" role="alert">
          {formError}
        </p>
      ) : null}
    </fieldset>
  );
}

function publicNumber(value: unknown): string {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? String(value + 1) : "—";
}

function UnlockDialog({
  file,
  error,
  busy,
  onCancel,
  onSubmit,
}: {
  file: LockedRaceFile;
  error: string | null;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (password: string) => void;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState("");
  const meta = file.meta;

  useEffect(() => {
    const node = dialogRef.current;
    if (!node) return;
    if (!node.open) node.showModal();
    return () => {
      if (node.open) node.close();
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="race-file-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        onCancel();
      }}
    >
      <h2 id={titleId}>Unlock race file</h2>
      <dl className="race-file-header">
        <div>
          <dt>Name</dt>
          <dd>{typeof meta.name === "string" ? meta.name : ""}</dd>
        </div>
        <div>
          <dt>Plural name</dt>
          <dd>{typeof meta.plural === "string" ? meta.plural : ""}</dd>
        </div>
        <div>
          <dt>Portrait</dt>
          <dd>{publicNumber(meta.portrait)}</dd>
        </div>
        <div>
          <dt>Sigil</dt>
          <dd>{publicNumber(meta.sigil)}</dd>
        </div>
        <div>
          <dt>Handicap points</dt>
          <dd>{typeof meta.handicapPoints === "number" ? meta.handicapPoints : "—"}</dd>
        </div>
      </dl>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const entered = draft;
          setDraft("");
          onSubmit(entered);
        }}
      >
        <label>
          Password
          <input
            type="password"
            autoComplete="current-password"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
        </label>
        <div className="identity-actions">
          <button type="submit" disabled={busy}>
            Unlock
          </button>
          <button type="button" className="secondary" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}
    </dialog>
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
                <span className="lrt-check-row">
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
                  <span className="lrt-name">{lrt.name}</span>
                </span>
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
        <aside className="lrt-note" id={noted ? `lrt-note-${noted.id}` : undefined} aria-live="polite">
          {noted ? (
            <>
              <h3>{noted.name}</h3>
              <p>{pointCost(noted.price)}</p>
              <p>{noted.effect}</p>
            </>
          ) : (
            <>
              <h3>Trait note</h3>
              <p>Hover or focus a trait to see its cost and effect.</p>
            </>
          )}
        </aside>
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
      <PopulationGraph race={race} />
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
            costNote={pointChangeLabel(economyPointChange(race, spec.key))}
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
        costNote={pointChangeLabel(arResourcePointChange(race.ar_res))}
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
      <p className="hint">Cheap −50% cost, Expensive +75% cost. Start level is 0 to 6 for every field; levels away from the baseline cost or refund advantage points.</p>
      <div className="wizard-research" role="table" aria-label="Research fields">
        <div className="wizard-research-head" role="row">
          <div role="columnheader">Field</div>
          <div role="columnheader">Research cost</div>
          <div role="columnheader">Start level</div>
          <div role="columnheader">Allowed</div>
        </div>
        {RESEARCH_FIELDS.map((field, index) => (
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
  field: (typeof RESEARCH_FIELDS)[number];
  index: number;
  editor: Editor;
}) {
  const { race, setRace, errors } = editor;
  const errorId = useId();
  const range = startLevelRange(race, index);
  const min = range.min;
  const max = range.max;
  const level = researchFieldLevel(race, index);
  const rate = researchFieldRate(race, index);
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
                  setRace(clampResearchLevels(withResearchRate(race, index, value)));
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
              setRace(withResearchLevel(race, index, next));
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
      <p className="review-handicap">
        Handicap points: {Math.max(0, points)} (bragging rights: leftover advantage points carried with this race)
      </p>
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
  costNote,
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
  costNote?: string;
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
      {costNote ? <p className="econ-cost">{costNote}</p> : null}
      {error && !omitError ? (
        <p id={errorId} className="field-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
