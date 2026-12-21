import { useEffect, useRef, useState } from "react";
import { defaultVictory, parseGameConfig, type GameConfig, type Size } from "@jason-stars/contracts";
import { fetchCatalog } from "../api";
import { navigate } from "../router";
import { GameEditor } from "./GameEditor";
import { GameParameters } from "./GameParameters";
import { Players, playersReady } from "./Players";
import { draftProblems, loadDraft, reduceDraft, saveDraft, type NewGameDraft } from "./draft";
import "./new-game.css";

const STEPS = [
  { step: "editor", label: "1 Game Editor", path: "/new/editor" },
  { step: "players", label: "2 Players", path: "/new/players" },
  { step: "parameters", label: "3 Game parameters", path: "/new/parameters" },
] as const;

export function NewGame({ step }: { step: "editor" | "players" | "parameters" }) {
  const [draft, setDraft] = useState<NewGameDraft>(() => loadDraft());
  const [sizes, setSizes] = useState<Size[]>([]);
  const [config, setConfig] = useState<GameConfig | null>(null);
  const created = useRef(false);

  useEffect(() => {
    void fetchCatalog().then((catalog) => setSizes(catalog.sizes)).catch(() => setSizes([]));
    void fetch("/api/game-config").then(async (response) => {
      if (!response.ok) return;
      const parsed = parseGameConfig(await response.json());
      if (parsed.ok) setConfig(parsed.value);
    }).catch(() => setConfig(null));
  }, []);

  useEffect(() => {
    if (!config || draft.victory) return;
    setDraft((current) => current.victory ? current : { ...current, victory: defaultVictory(config) });
  }, [config, draft.victory]);

  useEffect(() => {
    if (created.current) return;
    saveDraft(draft);
  }, [draft]);

  const cap = sizes.find((size) => size.name === draft.size)?.maxPlayers ?? 1;
  const problems = draftProblems(draft, sizes.length === 0 ? draft.players : cap);
  const nextPath = step === "editor" ? "/new/players" : step === "players" ? "/new/parameters" : null;
  const backPath = step === "parameters" ? "/new/players" : step === "players" ? "/new/editor" : null;

  function patch(next: Partial<NewGameDraft>) {
    setDraft((current) => reduceDraft(current, { type: "patch", patch: next }));
  }

  return (
    <div className="new-game">
      <header className="new-game-head">
        <p className="eyebrow">New Game</p>
        <h1>{STEPS.find((item) => item.step === step)?.label.slice(2)}</h1>
        <ol className="new-game-steps">
          {STEPS.map((item) => (
            <li key={item.step} aria-current={item.step === step ? "step" : undefined}>{item.label}</li>
          ))}
        </ol>
      </header>
      {step === "editor" ? <GameEditor draft={draft} sizes={sizes} onChange={patch} /> : null}
      {step === "players" ? <Players draft={draft} sizes={sizes} onChange={patch} /> : null}
      {step === "parameters" ? (
        <GameParameters
          draft={draft}
          sizes={sizes}
          config={config}
          onChange={patch}
          onCreated={() => { created.current = true; }}
        />
      ) : null}
      <div className="new-game-actions">
        <button type="button" onClick={() => navigate("/")}>Cancel</button>
        <button type="button" disabled={!backPath} onClick={() => backPath && navigate(backPath)}>Back</button>
        <button
          type="button"
          disabled={!nextPath || (step === "editor" && problems.length > 0) || (step === "players" && !playersReady(draft))}
          onClick={() => nextPath && navigate(nextPath)}
        >
          Next
        </button>
      </div>
    </div>
  );
}
