import { useEffect, useState, type FormEvent } from "react";
import { SEED_MAX, type Planet, type Size, type SizeName, type Universe } from "@jason-stars/contracts";
import { ApiError, fetchCatalog, fetchUniverse, generateUniverse, parseSeed } from "./api";
import { MapCanvas } from "./MapCanvas";
import { PlanetSummary } from "./PlanetSummary";
import { RaceWizard } from "./race/Wizard";
import { ResearchScreen } from "./research/ResearchScreen";
import { BattleLab } from "./battle/BattleLab";
import { BattlePage } from "./battle/BattlePage";
import { TechEditorGate, TechEditorWindow } from "./editor/gate";
import { TechTreeWindow } from "./research/TechTree";
import { ShipDesigner } from "./designer/ShipDesigner";
import { SandboxWindow } from "./sandbox/SandboxWindow";

const LABELS: Record<SizeName, string> = {
  small: "Small",
  medium: "Medium",
  large: "Large",
  huge: "Huge",
};

export function App() {
  const params = new URLSearchParams(window.location.search);
  if (params.get("tech-editor") === "1") return <TechEditorWindow />;
  if (params.get("tech-tree") === "1") return <TechTreeWindow />;
  return <GameApp />;
}

function GameApp() {
  const [sizes, setSizes] = useState<Size[] | null>(null);
  const [size, setSize] = useState<SizeName>("small");
  const [seedText, setSeedText] = useState("");
  const [universe, setUniverse] = useState<Universe | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [view, setView] = useState<"universe" | "research" | "battle" | "lab" | "designer" | "sandbox">("universe");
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

  async function generate(nextSize: SizeName, nextSeed: number) {
    setGenerating(true);
    setError(null);
    try {
      const next = await generateUniverse(nextSize, nextSeed);
      setUniverse(next);
      setSelectedId(null);
      setSize(next.size.name);
      setSeedText(String(next.seed));
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setGenerating(false);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const seed = parseSeed(seedText);
    if (seed === null) {
      setError(`Enter a whole number seed from 0 to ${SEED_MAX}.`);
      return;
    }
    void generate(size, seed);
  }

  function onRandom() {
    const bytes = new Uint32Array(1);
    crypto.getRandomValues(bytes);
    const seed = bytes[0] ?? 0;
    setSeedText(String(seed));
    void generate(size, seed);
  }

  const selected = universe?.planets.find((planet) => planet.id === selectedId) ?? null;
  const seedError = error?.toLowerCase().includes("seed") ?? false;

  return (
    <div className="app">
      <header className="top">
        <div>
          <p className="eyebrow">Jason Stars</p>
          <h1>{view === "research" ? "Research" : view === "designer" ? "Ship Designer" : view === "sandbox" ? "Balance Sandbox" : view === "battle" ? "Battle" : view === "lab" ? "Battle lab" : "Universe"}</h1>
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
              onChange={(event) => setSize(event.target.value as SizeName)}
            >
              {(sizes ?? []).map((option) => (
                <option key={option.name} value={option.name}>
                  {labelFor(option.name)} · {option.x} × {option.y} ly
                </option>
              ))}
            </select>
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
      {view === "designer" ? <ShipDesigner onClose={() => setView("universe")} /> : null}
      {view === "sandbox" ? <SandboxWindow onClose={() => setView("universe")} /> : null}
      {view === "battle" ? <BattlePage /> : null}
      {view === "lab" && battleLab ? <BattleLab /> : null}

      {view === "universe" ? <section className="map-panel" aria-label="Universe map">
        {universe ? (
          <div className="map-body">
            <MapCanvas
              universe={universe}
              selectedId={selected?.id ?? null}
              onSelect={(planet: Planet) => setSelectedId(planet.id)}
            />
            {selected ? <PlanetSummary planet={selected} /> : null}
          </div>
        ) : (
          <div className="map-empty">
            <h2>{emptyTitle(loading, loadFailed)}</h2>
            <p>{emptyCopy(loading, loadFailed)}</p>
          </div>
        )}
        <p className="status">
          {universe
            ? `${labelFor(universe.size.name)} · ${universe.size.x.toLocaleString("en-US")} × ${universe.size.y.toLocaleString("en-US")} ly · edges connect · ${universe.planets.length.toLocaleString("en-US")} planets · ${universe.planets.filter((planet) => planet.homeworld).length} homeworlds · seed ${universe.seed}.`
            : "No planets yet. Clusters are not drawn."}
        </p>
      </section> : null}
      {wizardOpen ? <RaceWizard onClose={() => setWizardOpen(false)} /> : null}
    </div>
  );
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
  return "Choose a size and a seed, then generate. The map shows planets only. Clusters are not drawn.";
}

function errorMessage(reason: unknown): string {
  if (reason instanceof ApiError) return reason.message;
  if (reason instanceof TypeError) return "Could not reach the server.";
  return "Could not reach the server.";
}
