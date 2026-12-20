import { useEffect, useState } from "react";
import type { InitialDiplomacy, Planet, Seat, Universe } from "@jason-stars/contracts";
import { raceIconId, racePortraitIndex } from "@jason-stars/engine/race";
import { MapCanvas } from "../MapCanvas";
import { PERSONA_LABELS } from "../launcher/seats";
import { navigate } from "../router";
import "./game-window.css";

type GameDetail = {
  id: string;
  name: string;
  year: number;
  seats: PublicSeat[];
  initialDiplomacy: InitialDiplomacy;
  universe: Universe;
};

type PublicSeat = Omit<Seat, "raceSnapshot">;

export function GameWindow({ id }: { id: string }) {
  const [game, setGame] = useState<GameDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedPoint, setSelectedPoint] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setGame(null);
    setMissing(false);
    setError(null);
    setSelectedId(null);
    setSelectedPoint(null);
    void loadGame(id).then((result) => {
      if (cancelled) return;
      if (result === "missing") {
        setMissing(true);
        return;
      }
      if (result === "error") {
        setError("Could not load that game.");
        return;
      }
      setGame(result);
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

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

  if (error) {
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

  if (!game) {
    return (
      <div className="route-page">
        <main>
          <p>Loading the game.</p>
        </main>
      </div>
    );
  }

  const selected = game.universe.planets.find((planet) => planet.id === selectedId) ?? null;

  return (
    <div className="game-window">
      <header className="game-window-bar">
        <div>
          <p className="eyebrow">Game</p>
          <h1>{game.name}</h1>
          <p className="game-window-meta">Year {game.year}</p>
          <p>Turn generation is not available yet</p>
        </div>
        <div className="game-window-actions">
          <a href="/admin?view=research" onClick={(event) => { event.preventDefault(); navigate("/admin?view=research"); }}>Research</a>
          <a href="/admin?view=designer" onClick={(event) => { event.preventDefault(); navigate("/admin?view=designer"); }}>Ship Designer</a>
          <a href="/admin?view=battle" onClick={(event) => { event.preventDefault(); navigate("/admin?view=battle"); }}>Battle</a>
          <button type="button" onClick={() => navigate("/")}>Back to launcher</button>
        </div>
      </header>
      <div className="game-window-body">
        <section className="map-panel" aria-label="Universe map">
          <div className="map-body">
            <MapCanvas
              universe={game.universe}
              selectedId={selected?.id ?? null}
              selectedPoint={selectedPoint}
              onSelect={(planet: Planet | null) => setSelectedId(planet?.id ?? null)}
              onSelectPoint={setSelectedPoint}
            />
          </div>
        </section>
        <aside className="game-window-side">
          <section aria-label="Players">
            <h2>Players</h2>
            <ul className="game-players">
              {game.seats.map((seat) => (
                <li key={seat.num}>
                  <img src={`/images/races/portraits/128/${raceIconId(racePortraitIndex(seat.raceMeta.portrait))}.png`} alt="" />
                  <div>
                    <p>{seat.raceMeta.name}</p>
                    <p>{playerLabel(seat)}</p>
                    <p>{seat.team ? `Team ${seat.team}` : "No team"} · {seat.alliance ? `Alliance ${seat.alliance}` : "No alliance"}</p>
                    <p>Handicap {seat.raceMeta.handicapPoints}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
          <section aria-label="Starting relations">
            <h2>Starting relations</h2>
            <RelationsTable seats={game.seats} diplomacy={game.initialDiplomacy} />
          </section>
        </aside>
      </div>
    </div>
  );
}

function RelationsTable({ seats, diplomacy }: { seats: PublicSeat[]; diplomacy: InitialDiplomacy }) {
  return (
    <table className="game-relations">
      <thead>
        <tr>
          <th>From</th>
          {seats.map((seat) => <th key={seat.num}>{seat.num}</th>)}
        </tr>
      </thead>
      <tbody>
        {seats.map((from) => (
          <tr key={from.num}>
            <th>{from.num}</th>
            {seats.map((to) => (
              <td key={to.num}>{from.num === to.num ? "—" : relationOf(diplomacy, from.num, to.num)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function relationOf(diplomacy: InitialDiplomacy, from: number, to: number): string {
  return diplomacy.relations.find((item) => item.from === from && item.to === to)?.relation ?? "—";
}

function playerLabel(seat: PublicSeat): string {
  if (seat.kind === "human") return "Human";
  const choice = seat.ai?.persona.resolvedPreset ?? seat.ai?.persona.choice ?? "balanced";
  const label = choice === "custom" || choice === "random" ? PERSONA_LABELS.balanced : PERSONA_LABELS[choice];
  return `AI · ${label}`;
}

async function loadGame(id: string): Promise<GameDetail | "missing" | "error"> {
  const response = await fetch(`/api/games/${id}`);
  if (response.status === 404) return "missing";
  if (!response.ok) return "error";
  const body = await response.json() as GameDetail;
  if (!isUniverse(body.universe) || !Array.isArray(body.seats) || !body.initialDiplomacy) return "error";
  const opened = await fetch(`/api/games/${id}/open`, { method: "POST" });
  if (!opened.ok) return "error";
  return body;
}

function isUniverse(value: unknown): value is Universe {
  if (!value || typeof value !== "object") return false;
  const universe = value as Partial<Universe>;
  return universe.schema === "universe" && Array.isArray(universe.planets) && !!universe.size;
}
