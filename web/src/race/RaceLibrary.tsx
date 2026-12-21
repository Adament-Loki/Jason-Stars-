import { useEffect, useRef, useState } from "react";
import { raceFromJson, raceIconId, racePortraitIndex, raceSigilIndex, sigilId } from "@jason-stars/engine/race";
import { navigate } from "../router";
import { RaceWizard } from "./Wizard";
import { classifyRaceFile, writeUnlockedRaceFile } from "./race-file";
import "./race-library.css";

const STORAGE_KEY = "jason-stars.race";
const IMPORTED_KEY = "jason-stars.race.imported";

type RaceRow = {
  id: string;
  name: string;
  prt: string;
  portrait: number;
  sigil: number;
  handicapPoints: number;
  locked: boolean;
};

type EditorState = {
  id?: string;
  initial?: unknown;
};

export function RaceLibrary() {
  const [races, setRaces] = useState<RaceRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void refresh();
    void importLocalRace();
  }, []);

  async function refresh() {
    const response = await fetch("/api/races");
    if (!response.ok) {
      setError("Could not load the race library.");
      return;
    }
    setRaces(await response.json() as RaceRow[]);
  }

  async function saveEnvelope(envelope: unknown, id?: string) {
    const response = await fetch(id ? `/api/races/${id}` : "/api/races", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(envelope),
    });
    if (!response.ok) {
      setError("Could not save that race.");
      return;
    }
    setError(null);
    await refresh();
  }

  async function importLocalRace() {
    if (localStorage.getItem(IMPORTED_KEY) === "1") return;
    const raw = localStorage.getItem(STORAGE_KEY);
    localStorage.setItem(IMPORTED_KEY, "1");
    if (!raw) return;
    try {
      await saveEnvelope(envelopeFrom(JSON.parse(raw) as unknown));
    } catch {
      setError("The saved race file could not be imported.");
    }
  }

  async function importFile(file: File) {
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      await saveEnvelope(envelopeFrom(parsed));
    } catch {
      setError("That file is not a race file.");
    }
  }

  async function editRace(row: RaceRow) {
    const response = await fetch(`/api/races/${row.id}`);
    if (!response.ok) {
      setError("Could not open that race.");
      return;
    }
    const body = await response.json() as { envelope: unknown };
    setEditor({ id: row.id, initial: body.envelope });
  }

  async function removeRace(row: RaceRow) {
    if (!window.confirm(`Delete ${row.name}?`)) return;
    const response = await fetch(`/api/races/${row.id}`, { method: "DELETE" });
    if (!response.ok) {
      setError("Could not delete that race.");
      return;
    }
    await refresh();
  }

  return (
    <div className="race-library">
      <header>
        <p className="eyebrow">Local game</p>
        <h1>Race library</h1>
        <p><a href="/" onClick={(event) => { event.preventDefault(); navigate("/"); }}>Back to the launcher</a></p>
      </header>
      <div className="race-library-actions">
        <button type="button" onClick={() => setEditor({})}>New race</button>
        <button type="button" onClick={() => fileRef.current?.click()}>Import race file...</button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void importFile(file);
          }}
        />
      </div>
      {error ? <p className="banner" role="alert">{error}</p> : null}
      {races.length === 0 ? <p>No races in the library.</p> : (
        <ul className="race-library-list">
          {races.map((race) => (
            <li key={race.id}>
              <img src={`/images/races/portraits/128/${raceIconId(racePortraitIndex(race.portrait))}.png`} alt="" />
              <img src={`/images/races/sigils/128/${sigilId(raceSigilIndex(race.sigil, race.portrait))}.png`} alt="" />
              <span>{race.name}</span>
              <span>{race.prt || "—"}</span>
              <span>Handicap {race.handicapPoints}</span>
              {race.locked ? <span aria-label="Locked">Locked</span> : null}
              <button type="button" onClick={() => void editRace(race)}>Edit</button>
              <button type="button" onClick={() => void removeRace(race)}>Delete</button>
            </li>
          ))}
        </ul>
      )}
      {editor ? (
        <RaceWizard
          initial={editor.initial}
          onClose={() => setEditor(null)}
          onFinish={(envelope) => {
            void saveEnvelope(envelope, editor.id);
          }}
        />
      ) : null}
    </div>
  );
}

function envelopeFrom(value: unknown): unknown {
  const kind = classifyRaceFile(value);
  if (kind === "locked" || kind === "unlocked") return value;
  if (kind === "plain") return writeUnlockedRaceFile(raceFromJson(value));
  throw new Error("damaged");
}
