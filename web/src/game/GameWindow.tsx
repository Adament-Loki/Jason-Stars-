import { useEffect, useState } from "react";
import type { GameEvent, Planet, PlanetState, PlayerView, Universe, WormholeStability } from "@jason-stars/contracts";
import { ShipDesigner } from "../designer/ShipDesigner";
import { MapCanvas, type MapIntel } from "../MapCanvas";
import { ResearchScreen } from "../research/ResearchScreen";
import { navigate } from "../router";
import { GameSession, type GameHeader, type TurnStatus } from "./GameSession";
import { PlanetPanel } from "./PlanetPanel";
import "./game-window.css";

export function GameWindow({ id }: { id: string }) {
  const [header, setHeader] = useState<GameHeader | null>(null);
  const [view, setView] = useState<PlayerView | null>(null);
  const [status, setStatus] = useState<TurnStatus | null>(null);
  const [messages, setMessages] = useState<GameEvent[]>([]);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedPoint, setSelectedPoint] = useState<{ x: number; y: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [screen, setScreen] = useState<"map" | "research" | "designer">("map");

  useEffect(() => {
    let cancelled = false;
    setHeader(null);
    setView(null);
    setMissing(false);
    setError(null);
    setSelectedId(null);
    setSelectedPoint(null);
    const session = new GameSession(id);
    void session.open().then(async (result) => {
      if (cancelled) return;
      if (result === "missing") {
        setMissing(true);
        return;
      }
      if (result === "error") {
        setError("Could not load that game.");
        return;
      }
      try {
        const [nextView, nextStatus, nextMessages] = await Promise.all([
          session.view(true),
          session.status(),
          session.messages(),
        ]);
        if (cancelled) return;
        setHeader(result);
        setView(nextView);
        setStatus(nextStatus);
        setMessages(nextMessages);
      } catch {
        if (!cancelled) setError("Could not load that game.");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  async function refresh(session: GameSession) {
    const [nextView, nextStatus, nextMessages] = await Promise.all([
      session.view(true),
      session.status(),
      session.messages(),
    ]);
    setView(nextView);
    setStatus(nextStatus);
    setMessages(nextMessages);
    setHeader((current) => current ? { ...current, year: nextStatus.year } : current);
  }

  async function submit() {
    if (!status) return;
    setBusy(true);
    try {
      const session = new GameSession(id);
      await session.submit(status.year);
      await refresh(session);
    } catch {
      setError("Could not submit the turn.");
    } finally {
      setBusy(false);
    }
  }

  async function unsubmit() {
    setBusy(true);
    try {
      const session = new GameSession(id);
      await session.unsubmit();
      await refresh(session);
    } catch {
      setError("Could not unsubmit the turn.");
    } finally {
      setBusy(false);
    }
  }

  if (missing) {
    return (
      <div className="route-page">
        <main>
          <h1>Game not found</h1>
          <p><a href="/" onClick={(event) => { event.preventDefault(); navigate("/"); }}>Back to the launcher</a></p>
        </main>
      </div>
    );
  }

  if (error && !view) {
    return (
      <div className="route-page">
        <main>
          <h1>Game</h1>
          <p role="alert">{error}</p>
          <p><a href="/" onClick={(event) => { event.preventDefault(); navigate("/"); }}>Back to the launcher</a></p>
        </main>
      </div>
    );
  }

  if (!header || !view || !status) {
    return (
      <div className="route-page">
        <main>
          <p>Loading the game.</p>
        </main>
      </div>
    );
  }

  const universe = universeFromView(header, view);
  const selected = view.planets.find((planet) => planet.id === selectedId) ?? null;
  const selectedFleet = view.fleets.find((fleet) => fleet.id === selectedId) ?? null;
  const ownedPlanets = view.planets.filter((planet): planet is PlanetState & { owned: true } => planet.owned);
  const ownedSelected = selected?.owned ? selected : null;
  const unlock = typeof view.derived?.nextConstructionUnlock === "number" ? view.derived.nextConstructionUnlock : null;

  if (screen === "designer") {
    return (
      <div className="game-window game-window-overlay">
        <ShipDesigner host="empire" gameId={id} onClose={() => { setScreen("map"); void refresh(new GameSession(id)); }} />
      </div>
    );
  }

  return (
    <div className="game-window">
      <header className="game-window-bar">
        <div>
          <p className="eyebrow">Game</p>
          <h1>{header.name}</h1>
          <p className="game-window-meta">Year {status.year}</p>
          <p>{status.submitted ? "Submitted" : "Orders open"}</p>
          <p className="game-window-caps">
            Designs {view.me.designSlots.ship[0]}/{view.me.designSlots.ship[1]} ships, {view.me.designSlots.starbase[0]}/{view.me.designSlots.starbase[1]} starbases
            {unlock ? ` · next +2/+2 at Construction ${unlock}` : ""}
          </p>
        </div>
        <div className="game-window-actions">
          <button type="button" onClick={() => setScreen(screen === "research" ? "map" : "research")}>{screen === "research" ? "Map" : "Research"}</button>
          <button type="button" onClick={() => setScreen("designer")}>Ship Designer</button>
          {status.submitted
            ? <button type="button" disabled={busy} onClick={() => void unsubmit()}>Unsubmit</button>
            : <button type="button" disabled={busy} onClick={() => void submit()}>Submit turn</button>}
          <button type="button" onClick={() => navigate("/")}>Back to launcher</button>
        </div>
      </header>
      {error ? <p className="game-window-error" role="alert">{error}</p> : null}
      {screen === "research" ? (
        <div className="game-window-research">
          <ResearchScreen gameId={id} submitted={status.submitted} onChanged={() => refresh(new GameSession(id))} />
        </div>
      ) : (
      <div className="game-window-body">
        <section className="map-panel" aria-label="Universe map">
          <div className="map-body">
            <MapCanvas
              universe={universe}
              selectedId={selected?.id ?? null}
              selectedPoint={selectedPoint}
              intel={intelFromView(view)}
              onSelect={(planet: Planet | null) => setSelectedId(planet?.id ?? null)}
              onSelectPoint={setSelectedPoint}
            />
          </div>
        </section>
        <aside className="game-window-side">
          <section aria-label="Planets">
            <h2>Planets</h2>
            <ul className="game-planets">
              {ownedPlanets.map((planet) => (
                <li key={planet.id}>
                  <button type="button" onClick={() => setSelectedId(planet.id)}>{planet.name}</button>
                </li>
              ))}
            </ul>
          </section>
          <section aria-label="Selection">
            <h2>Selection</h2>
            {ownedSelected ? (
              <PlanetPanel
                gameId={id}
                view={view}
                planet={ownedSelected}
                submitted={status.submitted}
                onChanged={() => refresh(new GameSession(id))}
              />
            ) : selected && !selected.owned ? (
              <p>{selected.name}{selected.intel ? " · scanned" : " · unexplored"}</p>
            ) : selectedFleet ? (
              <p>{selectedFleet.owned ? selectedFleet.name : "Seen fleet"}</p>
            ) : selectedPoint ? (
              <p>({selectedPoint.x}, {selectedPoint.y})</p>
            ) : (
              <p>Click a planet or a point on the map.</p>
            )}
          </section>
          <section aria-label="Messages">
            <h2>Messages</h2>
            {messages.length === 0 ? <p>No messages for this year.</p> : (
              <ul className="game-messages">
                {messages.map((message) => (
                  <li key={`${message.year}-${message.seq}`}>{message.type}</li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
      )}
    </div>
  );
}

function universeFromView(header: GameHeader, view: PlayerView): Universe {
  return {
    schema: "universe",
    schemaVersion: 1,
    size: header.universe.size,
    seed: 0,
    planets: view.planets.map((planet) => ({
      id: planet.id,
      name: planet.name,
      x: planet.x,
      y: planet.y,
      homeworld: planet.owned,
      baseRadiation: 50,
      baseGravity: 50,
      baseTemperature: 50,
      iron: { concentration: 0, surfaceKt: 0 },
      boron: { concentration: 0, surfaceKt: 0 },
      germanium: { concentration: 0, surfaceKt: 0 },
    })),
    wormholes: [],
    fleets: [],
    mysteryTraderFleets: [],
    mineFields: [],
    hazards: view.hazards.map((hazard) => ({
      id: hazard.id,
      kind: hazard.kind,
      x: hazard.x,
      y: hazard.y,
      radius: hazard.radius,
      createdYear: hazard.firstSeenYear,
      activeFromYear: hazard.firstSeenYear,
      expiresYear: null,
    })),
    wormholePairs: view.wormholes.flatMap((pair) => {
      if (!pair.a || !pair.b) return [];
      return [{
        id: pair.id,
        a: pair.a,
        b: pair.b,
        stability: (pair.stability ?? "stable") as WormholeStability,
        yearsAtPosition: 0,
      }];
    }),
  };
}

function intelFromView(view: PlayerView): MapIntel {
  return {
    fog: true,
    fleets: view.fleets.map((fleet) => {
      const color = view.players.find((player) => player.num === fleet.owner)?.color;
      return color
        ? { id: fleet.id, x: fleet.x, y: fleet.y, owned: fleet.owned, color }
        : { id: fleet.id, x: fleet.x, y: fleet.y, owned: fleet.owned };
    }),
    minefields: view.minefields.map((field) => ({
      id: field.id,
      x: field.x,
      y: field.y,
      radius: "radius" in field ? field.radius : Math.max(8, Math.sqrt(Math.max(1, field.mines))),
      owned: field.owner === view.me.num,
    })),
  };
}
