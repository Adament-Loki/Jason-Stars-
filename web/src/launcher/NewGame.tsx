import { useEffect, useRef, useState } from "react";
import {
  buildInitialDiplomacy,
  defaultVictory,
  parseGameConfig,
  validateGameSettings,
  type GameConfig,
  type Size,
} from "@jason-stars/contracts";
import { fetchCatalog } from "../api";
import { navigate } from "../router";
import { GameEditor } from "./GameEditor";
import { GameParameters } from "./GameParameters";
import { Players, playersReady } from "./Players";
import { RandomEventsStep } from "./RandomEventsStep";
import {
  FALLBACK_SIZES,
  clearDraft,
  draftProblems,
  loadDraft,
  reduceDraft,
  saveDraft,
  type NewGameDraft,
} from "./draft";
import { assignRandomSeats, seatsForValidation, settingsForDraft, syncSeats } from "./seats";
import "./new-game.css";

const STEPS = [
  { step: "editor", label: "1 Game Editor", path: "/new/editor" },
  { step: "events", label: "2 Random events", path: "/new/events" },
  { step: "players", label: "3 Players", path: "/new/players" },
  { step: "parameters", label: "4 Game parameters", path: "/new/parameters" },
] as const;

const CONFIG_RETRIES = 4;

export function NewGame({ step }: { step: "editor" | "events" | "players" | "parameters" }) {
  const [draft, setDraft] = useState<NewGameDraft>(() => loadDraft());
  const [sizes, setSizes] = useState<Size[]>(FALLBACK_SIZES);
  const [config, setConfig] = useState<GameConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [configLoading, setConfigLoading] = useState(true);
  const [createError, setCreateError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const created = useRef(false);
  const configAttempt = useRef(0);

  useEffect(() => {
    void fetchCatalog().then((catalog) => {
      if (catalog.sizes.length > 0) setSizes(catalog.sizes);
    }).catch(() => undefined);
    void loadGameConfig();
  }, []);

  useEffect(() => {
    if (!config || draft.victory) return;
    setDraft((current) => current.victory ? current : { ...current, victory: defaultVictory(config) });
  }, [config, draft.victory]);

  useEffect(() => {
    const seats = assignRandomSeats(syncSeats(draft.seats, draft.players));
    if (seatsChanged(draft.seats, seats)) setDraft((current) => ({ ...current, seats: assignRandomSeats(syncSeats(current.seats, current.players)) }));
  }, [draft.players, draft.seats]);

  useEffect(() => {
    if (created.current) return;
    saveDraft(draft);
  }, [draft]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector("dialog[open]")) return;
      navigate("/");
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const cap = sizes.find((size) => size.name === draft.size)?.maxPlayers ?? draft.players;
  const problems = draftProblems(draft, cap);
  const nextPath = step === "editor" ? "/new/events" : step === "events" ? "/new/players" : step === "players" ? "/new/parameters" : null;
  const backPath = step === "parameters" ? "/new/players" : step === "players" ? "/new/events" : step === "events" ? "/new/editor" : null;
  const victory = config ? (draft.victory ?? defaultVictory(config)) : draft.victory;
  const settings = settingsForDraft({ ...draft, victory });
  const createProblems = config ? validateGameSettings(settings, config) : [];
  const canCreate = Boolean(config) && playersReady(draft) && createProblems.length === 0 && !busy;

  function patch(next: Partial<NewGameDraft>) {
    setDraft((current) => reduceDraft(current, { type: "patch", patch: next }));
  }

  async function loadGameConfig() {
    const attempt = ++configAttempt.current;
    setConfigLoading(true);
    setConfigError(null);
    for (let tryIndex = 0; tryIndex < CONFIG_RETRIES; tryIndex += 1) {
      try {
        const response = await fetch("/api/game-config");
        if (!response.ok) throw new Error(`Game defaults returned status ${response.status}.`);
        const parsed = parseGameConfig(await response.json());
        if (!parsed.ok) throw new Error(parsed.problems[0]?.message ?? "Game defaults are invalid.");
        if (attempt !== configAttempt.current) return;
        setConfig(parsed.value);
        setConfigError(null);
        setConfigLoading(false);
        return;
      } catch (caught) {
        if (tryIndex < CONFIG_RETRIES - 1) {
          await wait(300 * (tryIndex + 1));
          continue;
        }
        if (attempt !== configAttempt.current) return;
        setConfig(null);
        setConfigError(caught instanceof Error ? caught.message : "Could not load game defaults.");
        setConfigLoading(false);
      }
    }
  }

  async function createGame() {
    if (!canCreate || !config) return;
    setBusy(true);
    setCreateError(null);
    try {
      const seats = seatsForValidation({ ...draft, seats: syncSeats(draft.seats, draft.players) });
      const body = {
        settings: settingsForDraft({ ...draft, victory: draft.victory ?? defaultVictory(config) }),
        seats,
        diplomacy: buildInitialDiplomacy(settingsForDraft({ ...draft, victory: draft.victory ?? defaultVictory(config) }), seats),
      };
      const createdResponse = await fetch("/api/games", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!createdResponse.ok) {
        const payload = await createdResponse.json() as { problems?: { message: string }[] };
        setCreateError(payload.problems?.[0]?.message ?? "Could not create the game.");
        return;
      }
      const game = await createdResponse.json() as { id: string };
      const opened = await fetch(`/api/games/${game.id}/open`, { method: "POST" });
      if (!opened.ok) {
        setCreateError("The game was saved but could not be opened.");
        return;
      }
      clearDraft();
      created.current = true;
      navigate(`/game/${game.id}`);
    } catch {
      setCreateError("Could not create the game.");
    } finally {
      setBusy(false);
    }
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
        <p className="new-game-hint">Escape cancels. Back and Next move between steps. Create game starts the match.</p>
      </header>
      {step === "editor" ? <GameEditor draft={draft} sizes={sizes} onChange={patch} /> : null}
      {step === "events" ? <RandomEventsStep draft={draft} onChange={patch} /> : null}
      {step === "players" ? <Players draft={draft} sizes={sizes} onChange={patch} /> : null}
      {step === "parameters" ? (
        <GameParameters
          draft={draft}
          sizes={sizes}
          config={config}
          loading={configLoading}
          error={configError}
          createError={createError}
          onRetry={() => void loadGameConfig()}
          onChange={patch}
        />
      ) : null}
      <div className="new-game-actions">
        <button type="button" onClick={() => navigate("/")}>Cancel</button>
        <button type="button" disabled={!backPath} onClick={() => backPath && navigate(backPath)}>Back</button>
        {step === "parameters" ? (
          <button type="button" disabled={!canCreate} onClick={() => void createGame()}>Create game</button>
        ) : (
          <button
            type="button"
            disabled={(step === "editor" && problems.length > 0) || (step === "players" && !playersReady(draft))}
            onClick={() => nextPath && navigate(nextPath)}
          >
            Next
          </button>
        )}
      </div>
    </div>
  );
}

function seatsChanged(current: NewGameDraft["seats"], next: NewGameDraft["seats"]): boolean {
  if (current.length !== next.length) return true;
  return next.some((seat, index) => {
    const previous = current[index];
    return !previous || previous.id !== seat.id || previous.race !== seat.race || previous.persona !== seat.persona || previous.kind !== seat.kind;
  });
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
