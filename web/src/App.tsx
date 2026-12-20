import { useEffect, useState, type FormEvent } from "react";
import { SEED_MAX, type Planet, type RandomEventSettings, type Size, type SizeName, type Universe } from "@jason-stars/contracts";
import { defaultEventSettings } from "@jason-stars/engine/events/client";
import { ApiError, fetchCatalog, fetchUniverse, generateUniverse, parseSeed } from "./api";
import { MapCanvas } from "./MapCanvas";
import { PlanetSummary } from "./PlanetSummary";
import { RaceWizard } from "./race/Wizard";
import { RandomEventsPanel } from "./events/RandomEventsPanel";
import { ResearchScreen } from "./research/ResearchScreen";
import { BattleLab } from "./battle/BattleLab";
import { BattlePage } from "./battle/BattlePage";
import { TechEditorGate, TechEditorWindow } from "./editor/gate";
import { TechTreeWindow } from "./research/TechTree";
import { ShipDesigner } from "./designer/ShipDesigner";
import { SandboxWindow } from "./sandbox/SandboxWindow";
import { adminRedirect, matchRoute, navigate, splitPath, usePath } from "./router";

const LABELS: Record<SizeName, string> = {
  small: "Small",
  medium: "Medium",
  large: "Large",
  huge: "Huge",
};

export function App() {
  const path = usePath();
  const redirect = adminRedirect(path);
  useEffect(() => {
    if (redirect) navigate(redirect, "replace");
  }, [redirect]);
  if (redirect) return null;

  const { pathname, search } = splitPath(path);
  const route = matchRoute(pathname);
  const params = new URLSearchParams(search);
  if (route.name === "admin") {
    if (params.get("tech-editor") === "1") return <TechEditorWindow />;
    if (params.get("tech-tree") === "1") return <TechTreeWindow />;
    return <GameApp />;
  }
  if (route.name === "launcher") return <LauncherPlaceholder />;
  if (route.name === "new") return <RoutePlaceholder title={newTitle(route.step)} />;
  if (route.name === "game") return <RoutePlaceholder title="Game" />;
  return <NotFound />;
}

function newTitle(step: "editor" | "players" | "parameters"): string {
  if (step === "editor") return "Game Editor";
  if (step === "players") return "Players";
  return "Game parameters";
}

function LauncherPlaceholder() {
  return (
    <div className="route-page">
      <main>
        <p className="eyebrow">Jason Stars</p>
        <h1>Launcher</h1>
        <p>Continue, Open, and New Game will live here.</p>
      </main>
      <footer className="route-footer">
        <a href="/admin" onClick={(event) => { event.preventDefault(); navigate("/admin"); }}>Admin tools</a>
      </footer>
    </div>
  );
}

function RoutePlaceholder({ title }: { title: string }) {
  return (
    <div className="route-page">
      <main>
        <p className="eyebrow">Jason Stars</p>
        <h1>{title}</h1>
        <p>This screen is not built yet.</p>
        <p><a href="/" onClick={(event) => { event.preventDefault(); navigate("/"); }}>Back to the launcher</a></p>
      </main>
    </div>
  );
}

function NotFound() {
  return (
    <div className="route-page">
      <main>
        <h1>Not found</h1>
        <p><a href="/" onClick={(event) => { event.preventDefault(); navigate("/"); }}>Back to the launcher</a></p>
      </main>
    </div>
  );
}

function GameApp() {
  const [sizes, setSizes] = useState<Size[] | null>(null);
  const [size, setSize] = useState<SizeName>("small");
  const [seedText, setSeedText] = useState("");
  const [playersText, setPlayersText] = useState("10");
  const [universe, setUniverse] = useState<Universe | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedPoint, setSelectedPoint] = useState<{ x: number; y: number } | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [eventsOpen, setEventsOpen] = useState(false);
  const [events, setEvents] = useState<RandomEventSettings>(() => defaultEventSettings());
  const [view, setView] = useState<"universe" | "research" | "battle" | "lab" | "designer" | "editor" | "sandbox">("universe");
  const [battleLab, setBattleLab] = useState(false);
  const [sandboxOn, setSandboxOn] = useState(false);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "F4") {
        event.preventDefault();
        setView("designer");
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/battle/meta")
      .then(async (response) => {
        if (!response.ok) return;
        const body = (await response.json()) as { battleLab?: boolean };
        if (!cancelled) setBattleLab(body.battleLab === true);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/sandbox/sets")
      .then((response) => {
        if (!cancelled) setSandboxOn(response.ok);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchCatalog(), fetchUniverse()])
      .then(([catalog, current]) => {
        if (cancelled) return;
        setSizes(catalog.sizes);
        if (!current) return;
        setUniverse(current);
        setSize(current.size.name);
        setSeedText(String(current.seed));
        const seated = current.planets.filter((planet) => planet.homeworld).length;
        if (seated > 0) setPlayersText(String(seated));
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        setLoadFailed(true);
        setError(errorMessage(reason));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function generate(nextSize: SizeName, nextSeed: number, nextPlayers: number) {
    setGenerating(true);
    setError(null);
    try {
      const next = await generateUniverse(nextSize, nextSeed, nextPlayers, events);
      setUniverse(next);
      setSelectedId(null);
      setSelectedPoint(null);
      setSize(next.size.name);
      setSeedText(String(next.seed));
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setGenerating(false);
    }
  }

  function playerCap(): number {
    return sizes?.find((option) => option.name === size)?.maxPlayers ?? 1;
  }

  function onSize(next: SizeName) {
    setSize(next);
    const cap = sizes?.find((option) => option.name === next)?.maxPlayers;
    const current = Number(playersText);
    if (cap && Number.isInteger(current) && current > cap) setPlayersText(String(cap));
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const seed = parseSeed(seedText);
    if (seed === null) {
      setError(`Enter a whole number seed from 0 to ${SEED_MAX}.`);
      return;
    }
    const players = parsePlayers(playersText, playerCap());
    if (players === null) {
      setError(`Enter a player count from 1 to ${playerCap()}.`);
      return;
    }
    void generate(size, seed, players);
  }

  function onRandom() {
    const bytes = new Uint32Array(1);
    crypto.getRandomValues(bytes);
    const seed = bytes[0] ?? 0;
    setSeedText(String(seed));
    const players = parsePlayers(playersText, playerCap());
    if (players === null) {
      setError(`Enter a player count from 1 to ${playerCap()}.`);
      return;
    }
    void generate(size, seed, players);
  }

  const selected = universe?.planets.find((planet) => planet.id === selectedId) ?? null;
  const seedError = error?.toLowerCase().includes("seed") ?? false;

  return (
    <div className="app">
      <header className="top">
        <div>
          <p className="eyebrow">Jason Stars</p>
          <p className="admin-label">Admin</p>
          <p className="admin-back"><a href="/" onClick={(event) => { event.preventDefault(); navigate("/"); }}>Back to launcher</a></p>
          <h1>{view === "research" ? "Research" : view === "designer" ? "Ship Designer" : view === "editor" ? "Ship Editor" : view === "sandbox" ? "Balance Sandbox" : view === "battle" ? "Battle" : view === "lab" ? "Battle lab" : "Universe"}</h1>
          <nav className="view-nav" aria-label="Main">
            <button type="button" aria-current={view === "universe" ? "page" : undefined} onClick={() => setView("universe")}>
              Universe
            </button>
            <button type="button" aria-current={view === "research" ? "page" : undefined} onClick={() => setView("research")}>
              Research
            </button>
            <button type="button" aria-current={view === "designer" ? "page" : undefined} onClick={() => setView("designer")}>
              Ship Designer
            </button>
            <button type="button" aria-current={view === "editor" ? "page" : undefined} onClick={() => setView("editor")}>
              Ship Editor
            </button>
            <button type="button" aria-current={view === "battle" ? "page" : undefined} onClick={() => setView("battle")}>
              Battle
            </button>
            {sandboxOn ? (
              <button type="button" aria-current={view === "sandbox" ? "page" : undefined} onClick={() => setView("sandbox")}>
                Sandbox
              </button>
            ) : null}
            {battleLab ? (
              <button type="button" aria-current={view === "lab" ? "page" : undefined} onClick={() => setView("lab")}>
                Battle lab
              </button>
            ) : null}
          </nav>
        </div>
        {view === "universe" ? <form onSubmit={onSubmit}>
          <label>
            Size
            <select
              name="size"
              value={size}
              disabled={!sizes || generating}
              onChange={(event) => onSize(event.target.value as SizeName)}
            >
              {(sizes ?? []).map((option) => (
                <option key={option.name} value={option.name}>
                  {labelFor(option.name)} · {option.x} × {option.y} ly
                </option>
              ))}
            </select>
          </label>
          <label>
            Players
            <input
              name="players"
              inputMode="numeric"
              autoComplete="off"
              value={playersText}
              aria-invalid={error?.toLowerCase().includes("player") ?? false}
              disabled={!sizes || generating}
              onChange={(event) => setPlayersText(event.target.value)}
            />
          </label>
          <label>
            Seed
            <input
              name="seed"
              inputMode="numeric"
              autoComplete="off"
              value={seedText}
              aria-invalid={seedError}
              disabled={generating}
              placeholder="e.g. 1"
              onChange={(event) => setSeedText(event.target.value)}
            />
          </label>
          <button type="submit" disabled={!sizes || generating}>
            {generating ? "Generating…" : "Generate"}
          </button>
          <button type="button" className="secondary" disabled={!sizes || generating} onClick={onRandom}>
            Random seed
          </button>
          <button type="button" className="secondary" onClick={() => setEventsOpen(true)}>
            Random events
          </button>
          <button type="button" className="secondary" onClick={() => setWizardOpen(true)}>
            Custom race
          </button>
          <TechEditorGate />
        </form> : <TechEditorGate />}
      </header>

      {error ? (
        <div className="banner" role="alert">
          {error}
        </div>
      ) : null}

      {view === "research" ? <ResearchScreen /> : null}
      {view === "designer" ? <ShipDesigner host="empire" onClose={() => setView("universe")} /> : null}
      {view === "editor" ? <ShipDesigner host="standalone" onClose={() => setView("universe")} /> : null}
      {view === "sandbox" ? <SandboxWindow onClose={() => setView("universe")} /> : null}
      {view === "battle" ? <BattlePage /> : null}
      {view === "lab" && battleLab ? <BattleLab /> : null}

      {view === "universe" ? <section className="map-panel" aria-label="Universe map">
        {universe ? (
          <div className="map-body">
            <MapCanvas
              universe={universe}
              selectedId={selected?.id ?? null}
              selectedPoint={selectedPoint}
              onSelect={(planet: Planet | null) => setSelectedId(planet?.id ?? null)}
              onSelectPoint={setSelectedPoint}
            />
            {selected ? <PlanetSummary planet={selected} /> : selectedPoint ? <SpacePoint point={selectedPoint} /> : null}
          </div>
        ) : (
          <div className="map-empty">
            <h2>{emptyTitle(loading, loadFailed)}</h2>
            <p>{emptyCopy(loading, loadFailed)}</p>
          </div>
        )}
        <p className="status">
          {universe
            ? `${labelFor(universe.size.name)} · ${universe.size.x.toLocaleString("en-US")} × ${universe.size.y.toLocaleString("en-US")} ly · edges connect · ${universe.planets.length.toLocaleString("en-US")} planets · ${universe.planets.filter((planet) => planet.homeworld).length} homeworlds${hazardSummary(universe)} · seed ${universe.seed}.`
            : "No planets yet. Clusters are not drawn."}
        </p>
      </section> : null}
      {wizardOpen ? <RaceWizard onClose={() => setWizardOpen(false)} /> : null}
      {eventsOpen ? (
        <RandomEventsPanel settings={events} onChange={setEvents} onClose={() => setEventsOpen(false)} />
      ) : null}
    </div>
  );
}

function SpacePoint({ point }: { point: { x: number; y: number } }) {
  return (
    <p className="planet-summary space-point">
      {formatLy(point.x)} × {formatLy(point.y)} ly
    </p>
  );
}

function formatLy(value: number): string {
  return value.toLocaleString("en-US", { maximumFractionDigits: 1, minimumFractionDigits: 0 });
}

function hazardSummary(universe: Universe): string {
  if (universe.hazards === undefined && universe.wormholePairs === undefined) return "";
  const hazards = universe.hazards ?? [];
  const count = (kind: "asteroidField" | "ionicNebula" | "methaneCloud") =>
    hazards.filter((hazard) => hazard.kind === kind).length;
  const pairs = universe.wormholePairs?.length ?? 0;
  return ` · ${count("asteroidField")} asteroid fields · ${count("ionicNebula")} ionic nebulae · ${count("methaneCloud")} methane clouds · ${pairs} wormholes`;
}

function labelFor(name: string): string {
  if (name === "small" || name === "medium" || name === "large" || name === "huge") return LABELS[name];
  return name;
}

function emptyTitle(loading: boolean, loadFailed: boolean): string {
  if (loading) return "Loading the universe…";
  if (loadFailed) return "Universe unavailable";
  return "No universe generated";
}

function emptyCopy(loading: boolean, loadFailed: boolean): string {
  if (loading) return "Checking the server for a committed universe.";
  if (loadFailed) return "The map stays empty until the server returns a universe.";
  return "Choose a size, a player count, and a seed, then generate. The map shows planets only. Clusters are not drawn.";
}

function parsePlayers(text: string, cap: number): number | null {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  if (!Number.isInteger(value) || value < 1 || value > cap) return null;
  return value;
}

function errorMessage(reason: unknown): string {
  if (reason instanceof ApiError) return reason.message;
  if (reason instanceof TypeError) return "Could not reach the server.";
  return "Could not reach the server.";
}
