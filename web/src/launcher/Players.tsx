import { useEffect, useMemo, useRef, useState } from "react";
import {
  ALLIANCE_LABELS,
  TEAM_LABELS,
  buildInitialDiplomacy,
  validateSeats,
  type RaceMeta,
  type Size,
} from "@jason-stars/contracts";
import {
  PRTS,
  PRTS_BY_ID,
  raceFromJson,
  raceIconId,
  racePortraitIndex,
  racePublicSummary,
  raceToJson,
  validate,
  type PrtId,
} from "@jason-stars/engine/race";
import { RaceWizard } from "../race/Wizard";
import {
  classifyRaceFile,
  isLockedRaceFile,
  openRaceDocument,
  unlockRaceFile,
  WRONG_RACE_PASSWORD,
} from "../race/race-file";
import type { DraftRace, DraftSeat, NewGameDraft } from "./draft";
import { forgetRace, recalledRace, rememberRace } from "./seat-memory";
import {
  PERSONA_LABELS,
  builtinDraftRace,
  moveHuman,
  moveSeat,
  personaAxes,
  seatsForValidation,
  settingsForDraft,
  syncSeats,
} from "./seats";

const PASSWORD_TRIES = 5;

type LibraryRace = { id: string; name: string; locked: boolean };

type PendingRace = {
  seatId: string;
  source: DraftRace["source"];
  envelope: unknown;
};

export function Players({
  draft,
  sizes,
  onChange,
}: {
  draft: NewGameDraft;
  sizes: Size[];
  onChange: (patch: Partial<NewGameDraft>) => void;
}) {
  const cap = sizes.find((size) => size.name === draft.size)?.maxPlayers ?? draft.players;
  const seats = syncSeats(draft.seats, draft.players);
  const [library, setLibrary] = useState<LibraryRace[]>([]);
  const [wizardSeat, setWizardSeat] = useState<string | null>(null);
  const [unlock, setUnlock] = useState<{ pending: PendingRace; tries: number; error: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dragFrom = useRef<number | null>(null);
  const fileInputs = useRef<Record<string, HTMLInputElement | null>>({});

  useEffect(() => {
    if (draft.seats.length !== seats.length || draft.seats.some((seat, index) => seat.id !== seats[index]?.id)) {
      onChange({ seats });
    }
  }, [draft.players, draft.seats, onChange, seats]);

  useEffect(() => {
    void fetch("/api/races").then(async (response) => {
      if (response.ok) setLibrary(await response.json() as LibraryRace[]);
    }).catch(() => setLibrary([]));
  }, []);

  const checked = useMemo(() => seatsForValidation({ ...draft, seats }), [draft, seats]);
  const problems = validateSeats(settingsForDraft({ ...draft, seats }), checked);
  const diplomacy = buildInitialDiplomacy(settingsForDraft(draft), checked);
  const humans = seats.filter((seat) => seat.kind === "human").length;
  const contradiction = problems.find((problem) => problem.path === "seats.alliance")?.message ?? null;

  function write(next: DraftSeat[]) {
    onChange({ seats: next, players: next.length });
  }

  function patchSeat(seatId: string, patch: Partial<DraftSeat>) {
    write(seats.map((seat) => seat.id === seatId ? { ...seat, ...patch } : seat));
  }

  async function fillFromEnvelope(seatId: string, source: DraftRace["source"], envelope: unknown) {
    const kind = classifyRaceFile(envelope);
    if (kind === "damaged") {
      setError("That file is not a race file.");
      return;
    }
    if (kind === "locked" && isLockedRaceFile(envelope)) {
      setUnlock({ pending: { seatId, source, envelope }, tries: 0, error: null });
      return;
    }
    try {
      const opened = openRaceDocument(envelope);
      const problems = validate(opened.race);
      if (problems.length > 0) {
        setError(problems.join("; "));
        return;
      }
      applyRace(seatId, source, opened.race, false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "That file is not a race file.");
    }
  }

  function applyRace(seatId: string, source: DraftRace["source"], race: ReturnType<typeof raceFromJson>, locked: boolean) {
    const summary = racePublicSummary(race);
    const meta: RaceMeta = {
      name: summary.name,
      plural: summary.plural,
      portrait: summary.portrait,
      sigil: summary.sigil,
      handicapPoints: summary.handicapPoints,
      prt: summary.prt,
    };
    const snapshot = raceToJson(race) as unknown as DraftRace["snapshot"];
    if (locked && snapshot) rememberRace(seatId, snapshot);
    else forgetRace(seatId);
    patchSeat(seatId, { race: { source, meta, locked, snapshot: locked ? null : snapshot } });
    setError(null);
  }

  async function chooseLibrary(seatId: string, raceId: string) {
    const response = await fetch(`/api/races/${raceId}`);
    if (!response.ok) {
      setError("Could not open that race.");
      return;
    }
    const body = await response.json() as { envelope: unknown };
    await fillFromEnvelope(seatId, { kind: "library", raceId }, body.envelope);
  }

  function chooseBuiltin(seatId: string, prt: PrtId) {
    patchSeat(seatId, { race: builtinDraftRace(prt) });
    forgetRace(seatId);
    setError(null);
  }

  async function submitUnlock(password: string) {
    if (!unlock || !isLockedRaceFile(unlock.pending.envelope)) return;
    try {
      const plain = await unlockRaceFile(unlock.pending.envelope, password);
      const race = raceFromJson(JSON.parse(plain) as unknown);
      const problems = validate(race);
      if (problems.length > 0) {
        setUnlock(null);
        setError(problems.join("; "));
        return;
      }
      applyRace(unlock.pending.seatId, unlock.pending.source, race, true);
      setUnlock(null);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : WRONG_RACE_PASSWORD;
      const tries = unlock.tries + 1;
      if (message === WRONG_RACE_PASSWORD && tries >= PASSWORD_TRIES) {
        setUnlock(null);
        setError(WRONG_RACE_PASSWORD);
        return;
      }
      setUnlock({ ...unlock, tries, error: message });
    }
  }

  return (
    <div className="players-screen">
      <div className="players-toolbar">
        <label>
          Number of players
          <input
            type="number"
            min={1}
            max={cap}
            value={draft.players}
            onChange={(event) => {
              const players = Number(event.target.value);
              onChange({ players, seats: syncSeats(seats, players) });
            }}
          />
        </label>
        <p className="seat-count">{humans} human, {seats.length - humans} AI</p>
      </div>
      {error ? <p className="banner" role="alert">{error}</p> : null}
      {contradiction ? <p className="banner" role="alert">{contradiction}</p> : null}
      <ol className="seat-list">
        {seats.map((seat, index) => {
          const friends = diplomacy.relations
            .filter((relation) => relation.from === index + 1 && relation.relation === "friend")
            .map((relation) => relation.to);
          const rowProblem = contradiction && seat.team && seat.alliance ? contradiction : null;
          const axes = personaAxes(seat.persona);
          return (
            <li
              key={seat.id}
              className="seat-row"
              draggable
              onDragStart={() => { dragFrom.current = index; }}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => {
                if (dragFrom.current === null) return;
                write(moveSeat(seats, dragFrom.current, index));
                dragFrom.current = null;
              }}
            >
              <div className="seat-order">
                <span>Seat {index + 1}</span>
                <button type="button" disabled={index === 0} onClick={() => write(moveSeat(seats, index, index - 1))}>Up</button>
                <button type="button" disabled={index === seats.length - 1} onClick={() => write(moveSeat(seats, index, index + 1))}>Down</button>
              </div>
              <label className="seat-color">
                Colour
                <input
                  type="color"
                  aria-label={`Colour for seat ${index + 1}`}
                  value={seat.color}
                  onChange={(event) => patchSeat(seat.id, { color: event.target.value })}
                />
              </label>
              {seat.race ? (
                <p className="seat-race-summary">
                  <img
                    className="seat-portrait"
                    src={`/images/races/portraits/128/${raceIconId(racePortraitIndex(seat.race.meta.portrait))}.png`}
                    alt=""
                  />
                  <span className="seat-race-name">{seat.race.meta.name}</span>
                </p>
              ) : <p className="seat-race-summary">No race chosen.</p>}
              <label>
                Race
                <select
                  aria-label={`Race for seat ${index + 1}`}
                  value={raceSelectValue(seat)}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (value.startsWith("lib:")) void chooseLibrary(seat.id, value.slice(4));
                    if (value.startsWith("prt:")) chooseBuiltin(seat.id, value.slice(4) as PrtId);
                  }}
                >
                  {seat.race && raceSelectValue(seat) === "" ? <option value="">{seat.race.meta.name}</option> : null}
                  {!seat.race ? <option value="">Choose a race</option> : null}
                  {library.map((race) => <option key={race.id} value={`lib:${race.id}`}>{race.name}{race.locked ? " (locked)" : ""}</option>)}
                  {PRTS.map((prt) => <option key={prt} value={`prt:${prt}`}>{PRTS_BY_ID[prt].name}</option>)}
                </select>
              </label>
              <label className="seat-file">
                File
                <input
                  ref={(node) => { fileInputs.current[seat.id] = node; }}
                  className="seat-file-input"
                  type="file"
                  accept=".json,application/json"
                  aria-label={`Load race file for seat ${index + 1}`}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (!file) return;
                    void file.text().then((text) => {
                      try {
                        void fillFromEnvelope(seat.id, { kind: "file", fileName: file.name }, JSON.parse(text) as unknown);
                      } catch {
                        setError("That file is not a race file.");
                      }
                    });
                  }}
                />
                <button
                  type="button"
                  className="seat-file-name"
                  title={seat.race?.source.kind === "file" ? seat.race.source.fileName : "Choose a race file"}
                  onClick={() => fileInputs.current[seat.id]?.click()}
                >
                  {seat.race?.source.kind === "file" ? seat.race.source.fileName : "Choose file"}
                </button>
              </label>
              <button type="button" onClick={() => setWizardSeat(seat.id)}>New race...</button>
              <label>
                Player
                <select
                  aria-label={`Player for seat ${index + 1}`}
                  value={seat.kind}
                  onChange={(event) => {
                    if (event.target.value === "human") write(moveHuman(seats, index));
                  }}
                >
                  <option value="human">Human</option>
                  <option value="ai">AI</option>
                </select>
              </label>
              {seat.kind === "ai" ? (
                <label>
                  Persona
                  <select
                    aria-label={`Persona for seat ${index + 1}`}
                    value={seat.persona}
                    title={`Research ${axes.research}, expansion ${axes.expansion}, aggression ${axes.aggression}`}
                    onChange={(event) => patchSeat(seat.id, { persona: event.target.value as DraftSeat["persona"] })}
                  >
                    {Object.entries(PERSONA_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
              ) : null}
              <label>
                Team
                <select
                  aria-label={`Team for seat ${index + 1}`}
                  value={seat.team ?? ""}
                  onChange={(event) => patchSeat(seat.id, { team: event.target.value || null })}
                >
                  <option value="">None</option>
                  {TEAM_LABELS.map((team) => <option key={team} value={team}>Team {team}</option>)}
                </select>
              </label>
              <label>
                Alliance
                <select
                  aria-label={`Alliance for seat ${index + 1}`}
                  value={seat.alliance ?? ""}
                  onChange={(event) => patchSeat(seat.id, { alliance: event.target.value || null })}
                >
                  <option value="">None</option>
                  {ALLIANCE_LABELS.map((alliance) => <option key={alliance} value={alliance}>Alliance {alliance}</option>)}
                </select>
              </label>
              <p className="seat-relations">{friends.length === 0 ? "No friends" : `Friends ${friends.join(", ")}`}</p>
              {seat.race?.locked && !recalledRace(seat.id) && !seat.race.snapshot ? <span>Password needed</span> : null}
              {rowProblem ? <p role="alert">{rowProblem}</p> : null}
            </li>
          );
        })}
      </ol>
      {wizardSeat ? (
        <RaceWizard
          onClose={() => setWizardSeat(null)}
          onFinish={(envelope) => {
            const seatId = wizardSeat;
            void fetch("/api/races", {
              method: "PUT",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(envelope),
            }).then(async (response) => {
              if (!response.ok) {
                setError("Could not save that race.");
                return;
              }
              const saved = await response.json() as { id: string };
              setLibrary((current) => [...current.filter((race) => race.id !== saved.id), { id: saved.id, name: "", locked: false }]);
              await fillFromEnvelope(seatId, { kind: "library", raceId: saved.id }, envelope);
              const listed = await fetch("/api/races");
              if (listed.ok) setLibrary(await listed.json() as LibraryRace[]);
            });
          }}
        />
      ) : null}
      {unlock ? (
        <form
          className="race-unlock"
          onSubmit={(event) => {
            event.preventDefault();
            const password = new FormData(event.currentTarget).get("password");
            if (typeof password === "string") void submitUnlock(password);
          }}
        >
          <p>{isLockedRaceFile(unlock.pending.envelope) ? unlock.pending.envelope.meta.name : "Locked race"}</p>
          <label>
            Password
            <input name="password" type="password" autoComplete="current-password" />
          </label>
          {unlock.error ? <p role="alert">{unlock.error}</p> : null}
          <button type="submit">Unlock</button>
          <button type="button" onClick={() => setUnlock(null)}>Cancel</button>
        </form>
      ) : null}
    </div>
  );
}

export function playersReady(draft: NewGameDraft): boolean {
  const seats = syncSeats(draft.seats, draft.players);
  if (seats.some((seat) => seat.race?.locked && !recalledRace(seat.id) && !seat.race.snapshot)) return false;
  return validateSeats(settingsForDraft({ ...draft, seats }), seatsForValidation({ ...draft, seats })).length === 0;
}

function raceSelectValue(seat: DraftSeat): string {
  if (seat.race?.source.kind === "builtin") return `prt:${seat.race.source.prt}`;
  if (seat.race?.source.kind === "library") return `lib:${seat.race.source.raceId}`;
  return "";
}
