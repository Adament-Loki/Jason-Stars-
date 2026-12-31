import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import type { GameSummary, SizeName } from "@jason-stars/contracts";
import { navigate } from "../router";
import { gameStatusLabel } from "./game-status";
import "./launcher.css";

const APP_VERSION = "0.0.0";
const PORTRAITS = [1, 2, 3, 4, 5, 6].map((n) => `/images/races/portraits/128/race-${String(n).padStart(2, "0")}.png`);

export function Launcher() {
  const [last, setLast] = useState<GameSummary | null | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (open) return;
    let cancelled = false;
    void loadLast().then((game) => {
      if (!cancelled) setLast(game);
    }).catch(() => {
      if (!cancelled) setLast(null);
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  async function continueGame() {
    if (!last) return;
    const response = await fetch(`/api/games/${last.id}/open`, { method: "POST" });
    if (!response.ok) {
      setError("Could not open that game.");
      return;
    }
    navigate(`/game/${last.id}`);
  }

  return (
    <div className="launcher">
      <div className="launcher-sky" aria-hidden="true">
        {PORTRAITS.map((src) => <img key={src} src={src} alt="" />)}
      </div>
      <main className="launcher-panel">
        <p className="eyebrow">Local game</p>
        <h1>Jason Stars</h1>
        <div className="launcher-actions">
          <button type="button" disabled={!last} onClick={() => void continueGame()}>
            Continue
          </button>
          {last ? <p className="launcher-hint">{last.name} · year {last.year}</p> : <p className="launcher-hint">No saved game yet</p>}
          <button type="button" onClick={() => setOpen(true)}>Open...</button>
          <button type="button" onClick={() => navigate("/new/editor")}>New Game</button>
        </div>
        {error ? <p className="banner" role="alert">{error}</p> : null}
      </main>
      <footer className="launcher-footer">
        <a href="/races" onClick={(event) => { event.preventDefault(); navigate("/races"); }}>Race library</a>
        <a href="/admin" onClick={(event) => { event.preventDefault(); navigate("/admin"); }}>Admin tools</a>
        <span>v{APP_VERSION}</span>
      </footer>
      <dialog
        ref={dialogRef}
        className="launcher-dialog"
        aria-labelledby={titleId}
        onClose={() => setOpen(false)}
        onCancel={() => setOpen(false)}
      >
        <OpenDialog titleId={titleId} onClose={() => setOpen(false)} onError={setError} />
      </dialog>
    </div>
  );
}

function OpenDialog({ titleId, onClose, onError }: { titleId: string; onClose: () => void; onError: (message: string) => void }) {
  const [games, setGames] = useState<GameSummary[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void refresh(setGames);
  }, []);

  async function openGame(id: string) {
    const response = await fetch(`/api/games/${id}/open`, { method: "POST" });
    if (!response.ok) {
      onError("Could not open that game.");
      return;
    }
    navigate(`/game/${id}`);
  }

  async function removeGame(game: GameSummary) {
    if (!window.confirm(`Delete ${game.name}?`)) return;
    const response = await fetch(`/api/games/${game.id}?confirm=1`, { method: "DELETE" });
    if (!response.ok) {
      onError("Could not delete that game.");
      return;
    }
    await refresh(setGames);
  }

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    let body: unknown;
    try {
      body = JSON.parse(await file.text()) as unknown;
    } catch {
      onError("That file is not a game document.");
      return;
    }
    const response = await fetch("/api/games/import", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      onError("Could not import that game.");
      return;
    }
    await refresh(setGames);
  }

  return (
    <>
      <h2 id={titleId}>Open a game</h2>
      {games.length === 0 ? <p>No saved games.</p> : (
        <ul className="launcher-list">
          {games.map((game) => (
            <li key={game.id}>
              <span>{game.name}</span>
              <span>Year {game.year}</span>
              <span>{gameStatusLabel(game.status)}</span>
              <span>{sizeLabel(game.size)}</span>
              <span>{game.humans} human · {game.ais} AI</span>
              <span>{game.lastOpenedAt ? `Last played ${game.lastOpenedAt.slice(0, 10)}` : "Not opened yet"}</span>
              <span className="launcher-list-actions">
                <button type="button" onClick={() => void openGame(game.id)}>Open</button>
                <button type="button" onClick={() => void removeGame(game)}>Delete</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="launcher-dialog-actions">
        <button type="button" onClick={() => fileRef.current?.click()}>Import game file...</button>
        <input ref={fileRef} type="file" accept=".game.json,.json,application/json" hidden onChange={(event) => void importFile(event)} />
        <button type="button" onClick={onClose}>Close</button>
      </div>
    </>
  );
}

async function loadLast(): Promise<GameSummary | null> {
  const response = await fetch("/api/games/last");
  if (response.status === 204) return null;
  if (!response.ok) return null;
  return response.json() as Promise<GameSummary>;
}

async function refresh(setGames: (games: GameSummary[]) => void): Promise<void> {
  const response = await fetch("/api/games");
  if (!response.ok) return;
  setGames(await response.json() as GameSummary[]);
}

function sizeLabel(size: SizeName): string {
  return size.slice(0, 1).toUpperCase() + size.slice(1);
}
