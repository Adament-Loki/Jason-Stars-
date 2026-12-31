import { useEffect, useRef, useState } from "react";
import type { BattleRecord, FleetState, GameEvent, Planet, PlanetState, PlayerView, Universe, Waypoint, WormholeStability } from "@jason-stars/contracts";
import { ShipDesigner } from "../designer/ShipDesigner";
import { MapCanvas, type MapCanvasHandle, type MapIntel } from "../MapCanvas";
import { nextPlanetClick } from "../map-fog";
import { removeWaypointAt, waypointIndexForDelete } from "./fleet-info";
import { appendFleetWaypoint, DEFAULT_FLEET_WARP, ownedFleetRoutes } from "./waypoints";
import { ResearchScreen } from "../research/ResearchScreen";
import { openTechTree } from "../research/TechTree";
import { navigate } from "../router";
import { BattlePlanEditor } from "./BattlePlanEditor";
import { FleetPanel } from "./FleetPanel";
import { BattleViewer, DiplomacyPanel, MessagesPanel, ReportsPanel, type ReportsSection } from "./GameReports";
import { GameSession, type GameHeader, type TurnStatus } from "./GameSession";
import { PlanetPanel } from "./PlanetPanel";
import { ProductionDialog } from "./ProductionDialog";
import { PlanetSummaryCard } from "./PlanetSummaryCard";
import { planetInfo } from "./planet-info";
import type { MapRelation, MapViewMode, PlanetDisplay } from "./map-view-mode";
import { fleetHoverName, fleetShipCount, planetHoverFromInfo, type FleetHover, type PlanetHover } from "./map-hover";
import { FindBox, RaceSummary, ShortcutHelp, SubmitConfirm } from "./GameHotkeySheets";
import {
  cycleId,
  findNamed,
  lowestOwnedFleetId,
  lowestOwnedPlanetId,
  messageTarget,
  ownedCycleIds,
  ownedFleetIds,
  seenFleetIds,
  selectionPoint,
  starbasePlanetIds,
} from "./game-hotkey-nav";
import type { HotkeyAction } from "./hotkeys";
import { useGameHotkeys } from "./useGameHotkeys";
import "./game-window.css";

const MIN_FLEET_WARP = 1;
const MAX_FLEET_WARP = 10;
const REPORT_CYCLE: ReportsSection[] = ["planets", "fleets", "battles"];
const VIEW_BY_ACTION: Partial<Record<HotkeyAction, MapViewMode>> = {
  "view-normal": "normal",
  "view-surface": "surface",
  "view-concentration": "concentration",
  "view-value": "value",
  "view-population": "population",
  "view-noinfo": "noinfo",
};

export function GameWindow({ id }: { id: string }) {
  const [header, setHeader] = useState<GameHeader | null>(null);
  const [view, setView] = useState<PlayerView | null>(null);
  const [status, setStatus] = useState<TurnStatus | null>(null);
  const [messages, setMessages] = useState<GameEvent[]>([]);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedPoint, setSelectedPoint] = useState<{ x: number; y: number } | null>(null);
  const [fleetWarp, setFleetWarp] = useState(DEFAULT_FLEET_WARP);
  const [busy, setBusy] = useState(false);
  const [screen, setScreen] = useState<"map" | "research" | "designer" | "reports" | "diplomacy" | "plans">("map");
  const [historyYear, setHistoryYear] = useState<number | null>(null);
  const [scores, setScores] = useState<{ num: number; name: string; score: number; status: string }[]>([]);
  const [battle, setBattle] = useState<BattleRecord | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [raceOpen, setRaceOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [submitOpen, setSubmitOpen] = useState(false);
  const [reportsSection, setReportsSection] = useState<ReportsSection>("all");
  const [messageIndex, setMessageIndex] = useState(-1);
  const [productionOpen, setProductionOpen] = useState(false);
  const [selectedWaypoint, setSelectedWaypoint] = useState<number | null>(null);
  const [messagesOpen, setMessagesOpen] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const mapApi = useRef<MapCanvasHandle | null>(null);
  const pendingMap = useRef<((api: MapCanvasHandle) => void) | null>(null);
  const hotkeyRef = useRef<(action: HotkeyAction) => void>(() => {});
  const hotkeysOn = Boolean(header && view && status && !missing && !battle && screen !== "designer");
  useGameHotkeys(hotkeysOn, (action) => hotkeyRef.current(action));

  useEffect(() => {
    let cancelled = false;
    setHeader(null);
    setView(null);
    setMissing(false);
    setError(null);
    setSelectedId(null);
    setSelectedPoint(null);
    setFleetWarp(DEFAULT_FLEET_WARP);
    setHistoryYear(null);
    setBattle(null);
    setHelpOpen(false);
    setRaceOpen(false);
    setFindOpen(false);
    setFindQuery("");
    setSubmitOpen(false);
    setReportsSection("all");
    setMessageIndex(-1);
    const session = new GameSession(id);
    void session.open().then(async (result) => {
      if (cancelled) return;
      if (result === "missing") {
        setMissing(true);
        return;
      }
      if (typeof result === "object" && "error" in result) {
        setError(result.error);
        return;
      }
      try {
        const [nextView, nextStatus, nextMessages, nextScores] = await Promise.all([
          session.view(true),
          session.status(),
          session.messages(),
          session.scores(),
        ]);
        if (cancelled) return;
        setHeader(result);
        setView(nextView);
        setStatus(nextStatus);
        setMessages(nextMessages);
        setScores(nextScores);
      } catch (caught) {
        if (!cancelled) setError(caught instanceof Error && caught.message ? caught.message : "Could not load that game.");
      }
    }).catch((caught: unknown) => {
      if (!cancelled) setError(caught instanceof Error && caught.message ? caught.message : "Could not load that game.");
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    setProductionOpen(false);
    setSelectedWaypoint(null);
  }, [selectedId]);

  async function refresh(session: GameSession) {
    const [nextView, nextStatus, nextMessages, nextScores] = await Promise.all([
      session.view(true),
      session.status(),
      session.messages(),
      session.scores(),
    ]);
    setView(nextView);
    setStatus(nextStatus);
    setMessages(nextMessages);
    setScores(nextScores);
    setMessageIndex(-1);
    setHistoryYear(null);
    setHeader((current) => current ? { ...current, year: nextStatus.year } : current);
  }

  async function openHistory(year: number) {
    if (!status) return;
    if (year === status.year) {
      await refresh(new GameSession(id));
      return;
    }
    const session = new GameSession(id);
    const [nextView, nextMessages] = await Promise.all([session.history(year), session.messages(year)]);
    setView(nextView);
    setMessages(nextMessages);
    setMessageIndex(-1);
    setHistoryYear(year);
  }

  async function openBattle(battleId: string) {
    try {
      const stored = await new GameSession(id).battle(battleId);
      setBattle(stored.record);
    } catch {
      setError("Could not load that battle.");
    }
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

  async function keepPlaying() {
    setBusy(true);
    try {
      const session = new GameSession(id);
      await session.keepPlaying();
      await refresh(session);
    } catch {
      setError("Could not keep playing.");
    } finally {
      setBusy(false);
    }
  }

  async function resign() {
    if (!status) return;
    if (!window.confirm("Resign this game? Your empire stays in play, and the turn no longer waits for you.")) return;
    setBusy(true);
    try {
      const session = new GameSession(id);
      const result = await session.appendOps([{ op: "resign", confirm: true }]);
      if (result.rejected.length > 0) {
        setError(result.rejected[0]?.messages[0]?.message ?? "Resign was rejected.");
        return;
      }
      await session.submit(status.year);
      await refresh(session);
    } catch {
      setError("Could not resign.");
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

  const currentView = view;
  const universe = universeFromView(header, currentView);
  const selected = view.planets.find((planet) => planet.id === selectedId) ?? null;
  const selectedFleet = view.fleets.find((fleet) => fleet.id === selectedId) ?? null;
  const ownedPlanets = view.planets.filter((planet): planet is PlanetState & { owned: true } => planet.owned);
  const ownedFleets = view.fleets.filter((fleet): fleet is FleetState & { owned: true } => fleet.owned);
  const homeworld = ownedPlanets.find((planet) => planet.homeworld) ?? ownedPlanets[0] ?? null;
  const ownedSelected = selected?.owned ? selected : null;
  const ownedFleet = selectedFleet?.owned ? selectedFleet : null;
  const unlock = typeof view.derived?.nextConstructionUnlock === "number" ? view.derived.nextConstructionUnlock : null;
  const readOnly = historyYear !== null;
  const finished = status.status === "finished";
  const winners = Array.isArray(view.derived?.winners) ? view.derived.winners as number[] : [];
  const winnerNames = view.players.filter((player) => winners.includes(player.num)).map((player) => player.name);
  const human = view.players.find((player) => player.num === view.me.num);
  const resigned = human?.status === "resigned";
  const ordersLocked = status.submitted || readOnly || finished || resigned;
  const years = Array.from({ length: status.year - 2399 }, (_, index) => 2400 + index);

  function withMap(run: (api: MapCanvasHandle) => void) {
    setScreen("map");
    if (mapApi.current) run(mapApi.current);
    else pendingMap.current = run;
  }

  function selectAndMaybeCenter(nextId: string, center: boolean) {
    setSelectedId(nextId);
    const point = selectionPoint(currentView, nextId, null);
    if (point) setSelectedPoint(point);
    if (center && point) withMap((api) => api.centerOn(point));
  }

  async function saveFleetWaypoints(fleetId: string, waypoints: Waypoint[]) {
    try {
      const result = await new GameSession(id).appendOps([{ op: "setWaypoints", fleetId, waypoints }]);
      if (result.rejected.length > 0) {
        setError(result.rejected[0]?.messages[0]?.message ?? "That order was rejected.");
        return;
      }
      setError(null);
      await refresh(new GameSession(id));
    } catch (caught) {
      setError(caught instanceof Error && caught.message ? caught.message : "Could not save those orders.");
    }
  }

  hotkeyRef.current = (action) => {
    if (helpOpen || raceOpen || submitOpen || productionOpen) {
      if (action === "escape") {
        setHelpOpen(false);
        setRaceOpen(false);
        setSubmitOpen(false);
        setProductionOpen(false);
      }
      return;
    }
    if (findOpen && action !== "escape" && action !== "find") return;

    const viewMode = VIEW_BY_ACTION[action];
    if (viewMode) {
      withMap((api) => api.setView(viewMode));
      return;
    }

    if (action === "help") {
      setHelpOpen(true);
      return;
    }
    if (action === "research-tree") {
      setScreen("research");
      openTechTree();
      return;
    }
    if (action === "reports-cycle") {
      if (screen !== "reports" || reportsSection === "all" || reportsSection === "scores") {
        setReportsSection("planets");
        setScreen("reports");
        return;
      }
      const index = REPORT_CYCLE.indexOf(reportsSection);
      const next = REPORT_CYCLE[index + 1];
      if (!next) {
        setScreen("map");
        setReportsSection("all");
        return;
      }
      setReportsSection(next);
      return;
    }
    if (action === "designer") {
      setScreen("designer");
      return;
    }
    if (action === "research") {
      setScreen("research");
      return;
    }
    if (action === "plans") {
      setScreen("plans");
      return;
    }
    if (action === "diplomacy") {
      setScreen("diplomacy");
      return;
    }
    if (action === "race") {
      setRaceOpen(true);
      return;
    }
    if (action === "submit") {
      if (ordersLocked) return;
      setSubmitOpen(true);
      return;
    }
    if (action === "scores") {
      setReportsSection("scores");
      setScreen("reports");
      return;
    }
    if (action === "toggle-scanner") {
      withMap((api) => api.toggleScanner());
      return;
    }
    if (action === "toggle-minefields") {
      withMap((api) => api.toggleMinefields());
      return;
    }
    if (action === "toggle-paths") {
      withMap((api) => api.togglePaths());
      return;
    }
    if (action === "toggle-names") {
      withMap((api) => api.toggleNames());
      return;
    }
    if (action === "toggle-ship-counts") {
      withMap((api) => api.toggleShipCounts());
      return;
    }
    if (action === "escape") {
      if (findOpen) {
        setFindOpen(false);
        return;
      }
      if (menuOpen) {
        setMenuOpen(false);
        return;
      }
      if (screen !== "map") {
        setScreen("map");
        setReportsSection("all");
        return;
      }
      setSelectedId(null);
      setSelectedPoint(null);
      return;
    }
    if (action === "find") {
      setFindOpen(true);
      setFindQuery("");
      return;
    }
    if (action === "zoom-in") {
      withMap((api) => api.zoomIn());
      return;
    }
    if (action === "zoom-out") {
      withMap((api) => api.zoomOut());
      return;
    }
    if (action === "message-prev" || action === "message-next" || action === "message-first" || action === "message-last") {
      if (messages.length === 0) return;
      if (action === "message-first") setMessageIndex(0);
      else if (action === "message-last") setMessageIndex(messages.length - 1);
      else if (action === "message-next") setMessageIndex((current) => current < 0 ? 0 : Math.min(messages.length - 1, current + 1));
      else setMessageIndex((current) => current < 0 ? messages.length - 1 : Math.max(0, current - 1));
      return;
    }
    if (action === "message-go") {
      const message = messages[messageIndex];
      if (!message) return;
      const target = messageTarget(message);
      if (!target) return;
      if (target.kind === "battle") {
        void openBattle(target.id);
        return;
      }
      setScreen("map");
      selectAndMaybeCenter(target.id, true);
      return;
    }
    if (action === "remove-waypoint") {
      if (!ownedFleet || ordersLocked) return;
      const index = waypointIndexForDelete(ownedFleet.waypoints, selectedWaypoint);
      if (index == null) return;
      void saveFleetWaypoints(ownedFleet.id, removeWaypointAt(ownedFleet.waypoints, index));
      setSelectedWaypoint(null);
      return;
    }
    if (action === "next-own" || action === "prev-own") {
      const next = cycleId(ownedCycleIds(currentView), selectedId, action === "next-own" ? 1 : -1);
      if (next) selectAndMaybeCenter(next, false);
      return;
    }
    if (action === "next-starbase" || action === "prev-starbase") {
      const next = cycleId(starbasePlanetIds(currentView), selectedId, action === "next-starbase" ? 1 : -1);
      if (next) selectAndMaybeCenter(next, false);
      return;
    }
    if (action === "production") {
      if (!ownedSelected) return;
      setScreen("map");
      setProductionOpen(true);
      return;
    }
    if (action === "center") {
      const point = selectionPoint(currentView, selectedId, selectedPoint);
      if (point) withMap((api) => api.centerOn(point));
      return;
    }
    if (action === "toggle-fleet-planet") {
      const fleetSelected = Boolean(selectedId && ownedFleetIds(currentView).includes(selectedId));
      const next = fleetSelected ? lowestOwnedPlanetId(currentView) : lowestOwnedFleetId(currentView) ?? lowestOwnedPlanetId(currentView);
      if (next) selectAndMaybeCenter(next, false);
      return;
    }
    if (action === "warp-down" || action === "warp-up") {
      if (!ownedFleet || ordersLocked) return;
      const step = action === "warp-up" ? 1 : -1;
      if (ownedFleet.waypoints.length > 1) {
        const nextLeg = ownedFleet.waypoints[1];
        if (!nextLeg || nextLeg.warp === "stargate") return;
        const warp = Math.max(MIN_FLEET_WARP, Math.min(MAX_FLEET_WARP, nextLeg.warp + step));
        const waypoints = ownedFleet.waypoints.map((waypoint, index) => index === 1 ? { ...waypoint, warp } : waypoint);
        void saveFleetWaypoints(ownedFleet.id, waypoints);
        return;
      }
      setFleetWarp((current) => Math.max(MIN_FLEET_WARP, Math.min(MAX_FLEET_WARP, current + step)));
      return;
    }
    if (action === "prev-seen" || action === "next-seen") {
      const next = cycleId(seenFleetIds(currentView), selectedId, action === "next-seen" ? 1 : -1);
      if (next) selectAndMaybeCenter(next, false);
    }
  };

  if (battle) {
    return <BattleViewer record={battle} onClose={() => setBattle(null)} />;
  }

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
          <p className="game-window-meta">Year {historyYear ?? status.year}{historyYear ? " · history" : ""}</p>
          <p>{readOnly ? "History" : finished ? "Finished" : resigned ? "Resigned" : status.submitted ? "Submitted" : "Orders open"}</p>
          {finished ? <p className="game-window-result" role="status">{winnerNames.length > 0 ? `${winnerNames.join(", ")} won.` : "The game is finished."}</p> : null}
          <p className="game-window-caps">
            Designs {view.me.designSlots.ship[0]}/{view.me.designSlots.ship[1]} ships, {view.me.designSlots.starbase[0]}/{view.me.designSlots.starbase[1]} starbases
            {unlock ? ` · next +2/+2 at Construction ${unlock}` : ""}
          </p>
        </div>
        <div className="game-window-actions" role="toolbar" aria-label="Game screens">
          <button type="button" title="Map" onClick={() => setScreen("map")}>Map</button>
          <button type="button" title="Research (F5)" onClick={() => setScreen("research")}>Research<span className="game-key-hint" aria-hidden="true">F5</span></button>
          <button type="button" title="Ship Designer (F4)" onClick={() => setScreen("designer")}>Ship Designer<span className="game-key-hint" aria-hidden="true">F4</span></button>
          <button type="button" title="Battle plans (F6)" onClick={() => setScreen("plans")}>Battle plans<span className="game-key-hint" aria-hidden="true">F6</span></button>
          <button type="button" title="Diplomacy (F7)" onClick={() => setScreen("diplomacy")}>Diplomacy<span className="game-key-hint" aria-hidden="true">F7</span></button>
          <button type="button" title="Reports (F3)" onClick={() => { setReportsSection("all"); setScreen("reports"); }}>Reports<span className="game-key-hint" aria-hidden="true">F3</span></button>
          <label>
            History
            <select aria-label="History year" value={historyYear ?? status.year} onChange={(event) => void openHistory(Number(event.target.value))}>
              {years.map((year) => <option key={year} value={year}>{year}</option>)}
            </select>
          </label>
          {readOnly || finished || resigned ? null : status.submitted
            ? <button type="button" className="game-submit" disabled={busy} onClick={() => void unsubmit()}>Unsubmit</button>
            : <button type="button" className="game-submit" title="Submit turn (F9)" disabled={busy} onClick={() => void submit()}>Submit turn</button>}
          {finished && !readOnly ? <button type="button" disabled={busy} onClick={() => void keepPlaying()}>Keep playing</button> : null}
          <div className="game-window-menu">
            <button type="button" aria-expanded={menuOpen} aria-haspopup="menu" onClick={() => setMenuOpen((open) => !open)}>Menu</button>
            {menuOpen ? (
              <div className="game-window-menu-list" role="menu">
                {readOnly || finished || resigned ? null : <button type="button" disabled={busy} onClick={() => { setMenuOpen(false); void resign(); }}>Resign</button>}
                <button type="button" onClick={() => navigate("/")}>Back to launcher</button>
              </div>
            ) : null}
          </div>
        </div>
      </header>
      {error ? <p className="game-window-error" role="alert">{error}</p> : null}
      {screen === "research" ? (
        <div className="game-window-research">
          <ResearchScreen gameId={id} submitted={status.submitted || readOnly} onChanged={() => refresh(new GameSession(id))} />
        </div>
      ) : screen === "plans" ? (
        <div className="game-window-research">
          <BattlePlanEditor gameId={id} view={view} submitted={status.submitted || readOnly} onChanged={() => refresh(new GameSession(id))} />
        </div>
      ) : screen === "diplomacy" ? (
        <div className="game-window-research">
          <DiplomacyPanel gameId={id} view={view} submitted={status.submitted || readOnly} onChanged={() => refresh(new GameSession(id))} />
        </div>
      ) : screen === "reports" ? (
        <div className="game-window-research">
          <ReportsPanel
            view={view}
            scores={scores}
            section={reportsSection}
            onOpenBattle={(battleId) => void openBattle(battleId)}
            onSelect={(id) => {
              setScreen("map");
              selectAndMaybeCenter(id, true);
            }}
          />
        </div>
      ) : (
      <div className="game-window-body">
        <aside className="game-window-command" aria-label="Command">
          <section aria-label="Planets">
            <h2>Planets</h2>
            <ul className="game-command-list">
              {ownedPlanets.map((planet) => {
                const info = planetInfo(view, planet.id);
                const hab = info?.hab;
                const pop = info?.population;
                return (
                  <li key={planet.id}>
                    <button type="button" aria-pressed={selectedId === planet.id} onClick={() => setSelectedId(planet.id)}>
                      <span>{planet.name}</span>
                      <span className="game-command-hint" aria-hidden="true">{hab === null || hab === undefined ? "—" : `${hab}%`} · {pop === null || pop === undefined ? "—" : pop.toLocaleString()}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
          <section aria-label="Fleets">
            <h2>Fleets</h2>
            <ul className="game-command-list">
              {ownedFleets.map((fleet) => {
                const orbit = fleet.orbiting ? view.planets.find((planet) => planet.id === fleet.orbiting)?.name : null;
                return (
                  <li key={fleet.id}>
                    <button type="button" aria-pressed={selectedId === fleet.id} onClick={() => setSelectedId(fleet.id)}>
                      <span>{fleet.name}</span>
                      <span className="game-command-hint" aria-hidden="true">{orbit ?? `${fleet.x.toFixed(0)}, ${fleet.y.toFixed(0)}`}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
          <div className="game-command-nav">
            <button type="button" title="Previous (p)" onClick={() => {
              const next = cycleId(ownedCycleIds(currentView), selectedId, -1);
              if (next) setSelectedId(next);
            }}>Prev</button>
            <button type="button" title="Next (n)" onClick={() => {
              const next = cycleId(ownedCycleIds(currentView), selectedId, 1);
              if (next) setSelectedId(next);
            }}>Next</button>
          </div>
        </aside>
        <section className="map-panel" aria-label="Universe map">
          <div className="map-body">
            <MapCanvas
              universe={universe}
              selectedId={selectedId}
              selectedPoint={selectedPoint}
              intel={intelFromView(view)}
              focusPoint={homeworld ? { x: homeworld.x, y: homeworld.y } : null}
              onMapReady={(handle) => {
                mapApi.current = handle;
                if (handle && pendingMap.current) {
                  const run = pendingMap.current;
                  pendingMap.current = null;
                  run(handle);
                }
              }}
              onSelect={(planet: Planet | null) => {
                if (!planet) {
                  setSelectedId(null);
                  return;
                }
                const owned = view.planets.find((item) => item.id === planet.id && item.owned);
                if (!owned) {
                  setSelectedId(planet.id);
                  return;
                }
                setSelectedId(nextPlanetClick(planet.id, selectedId, fleetsAtPlanet(view, planet.id)));
              }}
              onSelectPoint={setSelectedPoint}
              onSelectFleet={setSelectedId}
              onShiftDestination={({ planet, point }) => {
                if (!ownedFleet || ordersLocked) return;
                const target = planet
                  ? { kind: "planet" as const, id: planet.id }
                  : { kind: "space" as const, x: point.x, y: point.y };
                const waypoints = appendFleetWaypoint(ownedFleet, target, fleetWarp);
                void new GameSession(id).appendOps([{ op: "setWaypoints", fleetId: ownedFleet.id, waypoints }]).then(async (result) => {
                  if (result.rejected.length > 0) {
                    setError(result.rejected[0]?.messages[0]?.message ?? "That order was rejected.");
                    return;
                  }
                  setError(null);
                  await refresh(new GameSession(id));
                }).catch((caught: unknown) => {
                  setError(caught instanceof Error && caught.message ? caught.message : "Could not save those orders.");
                });
              }}
            />
          </div>
          <div className={`game-window-messages${messagesOpen ? "" : " is-collapsed"}`}>
            <button type="button" className="game-messages-toggle" aria-expanded={messagesOpen} onClick={() => setMessagesOpen((open) => !open)}>
              {messagesOpen ? "Hide messages" : "Show messages"}
            </button>
            {messagesOpen ? (
              <MessagesPanel
                gameId={id}
                view={view}
                messages={messages}
                submitted={status.submitted || readOnly}
                selectedIndex={messageIndex}
                onSelect={setMessageIndex}
                onGo={setSelectedId}
                onOpenBattle={(battleId) => void openBattle(battleId)}
                onChanged={() => refresh(new GameSession(id))}
              />
            ) : null}
          </div>
        </section>
        <aside className="game-window-side">
          <section aria-label="Selection">
            <h2>Selection</h2>
            {ownedSelected ? (
              <>
                <PlanetSummaryCard view={view} planetId={ownedSelected.id} />
                <PlanetPanel
                  gameId={id}
                  view={view}
                  planet={ownedSelected}
                  submitted={ordersLocked}
                  onChanged={() => refresh(new GameSession(id))}
                  onChangeProduction={() => setProductionOpen(true)}
                />
              </>
            ) : ownedFleet ? (
              <FleetPanel
                gameId={id}
                view={view}
                fleet={ownedFleet}
                submitted={ordersLocked}
                readOnly={readOnly}
                warp={fleetWarp}
                selectedWaypoint={selectedWaypoint}
                onWarpChange={setFleetWarp}
                onSelectWaypoint={setSelectedWaypoint}
                onChanged={() => refresh(new GameSession(id))}
              />
            ) : selected && !selected.owned ? (
              <PlanetSummaryCard view={view} planetId={selected.id} />
            ) : selectedFleet ? (
              <p>Seen fleet</p>
            ) : selectedPoint ? (
              <p>({selectedPoint.x}, {selectedPoint.y})</p>
            ) : (
              <p>Click a planet or a point on the map.</p>
            )}
          </section>
        </aside>
      </div>
      )}
      {productionOpen && ownedSelected ? (
        <ProductionDialog
          gameId={id}
          view={view}
          planet={ownedSelected}
          submitted={ordersLocked}
          onChanged={() => refresh(new GameSession(id))}
          onClose={() => setProductionOpen(false)}
        />
      ) : null}
      {helpOpen ? <ShortcutHelp onClose={() => setHelpOpen(false)} /> : null}
      {raceOpen ? <RaceSummary view={view} onClose={() => setRaceOpen(false)} /> : null}
      {findOpen ? (
        <FindBox
          query={findQuery}
          onQuery={setFindQuery}
          onSubmit={() => {
            const hit = findNamed(currentView, findQuery);
            setFindOpen(false);
            if (!hit) return;
            setScreen("map");
            selectAndMaybeCenter(hit.id, true);
          }}
          onClose={() => setFindOpen(false)}
        />
      ) : null}
      {submitOpen ? (
        <SubmitConfirm
          onConfirm={() => {
            setSubmitOpen(false);
            void submit();
          }}
          onClose={() => setSubmitOpen(false)}
        />
      ) : null}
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
    sensors: view.sensors ?? [],
    knownPlanetIds: view.planets.filter((planet) => planet.owned || planet.intel).map((planet) => planet.id),
    planetDisplay: planetDisplayFromView(view),
    planetHover: planetHoverFromView(view),
    fleetHover: fleetHoverFromView(view),
    routes: ownedFleetRoutes(view),
    fleets: view.fleets.map((fleet) => {
      const color = view.players.find((player) => player.num === fleet.owner)?.color;
      const shipCount = fleet.owned
        ? fleetShipCount(true, fleet.tokens, null)
        : fleetShipCount(false, null, fleet.designs);
      return color
        ? { id: fleet.id, x: fleet.x, y: fleet.y, owned: fleet.owned, color, shipCount }
        : { id: fleet.id, x: fleet.x, y: fleet.y, owned: fleet.owned, shipCount };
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

function planetHoverFromView(view: PlayerView): Record<string, PlanetHover> {
  const hover: Record<string, PlanetHover> = {};
  for (const planet of view.planets) {
    const info = planetInfo(view, planet.id);
    if (!info) continue;
    const card = planetHoverFromInfo(info);
    if (card) hover[planet.id] = card;
  }
  return hover;
}

function fleetHoverFromView(view: PlayerView): Record<string, FleetHover> {
  const hover: Record<string, FleetHover> = {};
  for (const fleet of view.fleets) {
    const owner = view.players.find((player) => player.num === fleet.owner);
    hover[fleet.id] = {
      kind: "fleet",
      id: fleet.id,
      name: fleetHoverName(fleet.owned, fleet.owned ? fleet.name : null),
      ownerName: owner?.name ?? "Unknown",
      ownerColor: owner?.color ?? null,
      shipCount: fleet.owned
        ? fleetShipCount(true, fleet.tokens, null)
        : fleetShipCount(false, null, fleet.designs),
    };
  }
  return hover;
}

function planetDisplayFromView(view: PlayerView): Record<string, PlanetDisplay> {
  const display: Record<string, PlanetDisplay> = {};
  for (const planet of view.planets) {
    const info = planetInfo(view, planet.id);
    if (!info) continue;
    const known = info.status === "owned" || info.status === "scanned";
    display[planet.id] = {
      status: info.status,
      name: info.name,
      ownerColor: known ? info.owner.color : null,
      owned: info.status === "owned",
      relation: known ? relationFor(view, planet) : null,
      hab: known ? info.hab : null,
      surface: known ? info.surface : null,
      conc: known ? info.conc : null,
      population: known ? info.population : null,
    };
  }
  return display;
}

function relationFor(view: PlayerView, planet: PlayerView["planets"][number]): MapRelation | null {
  if (planet.owned) return "self";
  const intel = planet.intel;
  if (!intel?.ownerKnown || intel.owner === null) return null;
  const owner = intel.owner;
  if (owner === view.me.num) return "self";
  const relation = view.me.relations[String(owner)];
  if (relation === "friend" || relation === "enemy" || relation === "neutral") return relation;
  return "neutral";
}

function fleetsAtPlanet(view: PlayerView, planetId: string): string[] {
  const planet = view.planets.find((item) => item.id === planetId);
  return view.fleets
    .filter((fleet): fleet is FleetState & { owned: true } => fleet.owned)
    .filter((fleet) => fleet.orbiting === planetId || (planet !== undefined && fleet.x === planet.x && fleet.y === planet.y))
    .slice()
    .sort((left, right) => left.num - right.num || left.id.localeCompare(right.id))
    .map((fleet) => fleet.id);
}
