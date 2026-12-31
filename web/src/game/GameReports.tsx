import { useMemo, useState } from "react";
import type { GameEvent, PlayerView } from "@jason-stars/contracts";
import type { BattleRecord } from "@jason-stars/contracts";
import { raceSigilIndex, sigilId } from "@jason-stars/engine/race";
import { BattleScreen } from "../battle/BattleScreen";
import { GameSession } from "./GameSession";
import { MESSAGE_ICON, messageCategory, messageText } from "./message-text";
import {
  fleetReportRows,
  formatReportNumber,
  knownPlanetRows,
  sortFleetRows,
  sortPlanetRows,
  type FleetReportSort,
  type PlanetReportSort,
  type PlanetReportTab,
} from "./report-rows";

export function DiplomacyPanel(props: {
  gameId: string;
  view: PlayerView;
  submitted: boolean;
  onChanged: () => Promise<void>;
}) {
  const locked = new Set(Array.isArray(props.view.derived?.lockedRelations) ? props.view.derived.lockedRelations as number[] : []);
  const [message, setMessage] = useState<string | null>(null);

  async function setRelation(playerNum: number, relation: "friend" | "neutral" | "enemy") {
    setMessage(null);
    try {
      const result = await new GameSession(props.gameId).appendOps([{ op: "setRelation", playerNum, relation }]);
      if (result.rejected.length > 0) {
        setMessage(result.rejected[0]?.messages[0]?.message ?? "That order was rejected.");
        return;
      }
      await props.onChanged();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Could not save those orders.");
    }
  }

  return (
    <section className="game-reports" aria-label="Diplomacy">
      <h2>Diplomacy</h2>
      <p className="game-screen-hint">F7 opens this screen. Team relations stay locked.</p>
      {message ? <p className="planet-error" role="alert">{message}</p> : null}
      <ul className="diplomacy-list">
        {props.view.players.filter((player) => player.num !== props.view.me.num).map((player) => {
          const relation = props.view.me.relations[String(player.num)] ?? "neutral";
          const teamLocked = locked.has(player.num);
          const sigil = playerSigil(props.view, player.num);
          return (
            <li key={player.num} className="diplomacy-row">
              <span className="diplomacy-mark" style={{ borderColor: player.color }} aria-hidden="true">
                {sigil == null ? <span className="diplomacy-swatch" style={{ background: player.color }} /> : (
                  <img src={`/images/races/sigils/32/${sigilId(sigil)}.png`} alt="" width={32} height={32} />
                )}
              </span>
              <span className="diplomacy-name">
                <span style={{ color: player.color }}>{player.name}</span>
                <span className="diplomacy-race">{player.raceName}</span>
              </span>
              {teamLocked ? (
                <span className={`relation-chip relation-chip-${relation} relation-chip-locked`}>
                  {relationLabel(relation)} · Locked
                </span>
              ) : (
                <span className="relation-chips" role="group" aria-label={`Relation with ${player.name}`}>
                  {RELATIONS.map((choice) => (
                    <button
                      key={choice}
                      type="button"
                      className={`relation-chip relation-chip-${choice}`}
                      aria-pressed={relation === choice}
                      disabled={props.submitted}
                      onClick={() => void setRelation(player.num, choice)}
                    >
                      {relationLabel(choice)}
                    </button>
                  ))}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const RELATIONS = ["friend", "neutral", "enemy"] as const;

function relationLabel(relation: "friend" | "neutral" | "enemy"): string {
  if (relation === "friend") return "Friend";
  if (relation === "enemy") return "Enemy";
  return "Neutral";
}

function playerSigil(view: PlayerView, playerNum: number): number | null {
  const raw = view.derived?.playerSigils;
  if (raw && typeof raw === "object") {
    const value = (raw as Record<string, unknown>)[String(playerNum)];
    if (typeof value === "number") return value;
  }
  if (playerNum !== view.me.num) return null;
  const portrait = typeof view.me.race.portrait === "number" ? view.me.race.portrait : 0;
  const sigil = view.me.race.sigil === null || typeof view.me.race.sigil === "number" ? view.me.race.sigil : null;
  return raceSigilIndex(sigil, portrait);
}

export type ReportsSection = "all" | "planets" | "fleets" | "battles" | "scores";

export function ReportsPanel(props: {
  view: PlayerView;
  scores: { num: number; name: string; score: number; status: string }[];
  onOpenBattle: (id: string) => void;
  onSelect?: (id: string) => void;
  section?: ReportsSection;
}) {
  const section = props.section ?? "all";
  const [sort, setSort] = useState<"name" | "score">("name");
  const [planetTab, setPlanetTab] = useState<PlanetReportTab>("all");
  const [planetSort, setPlanetSort] = useState<PlanetReportSort>("name");
  const [planetDesc, setPlanetDesc] = useState(false);
  const [fleetSort, setFleetSort] = useState<FleetReportSort>("name");
  const [fleetDesc, setFleetDesc] = useState(false);
  const planets = useMemo(
    () => sortPlanetRows(knownPlanetRows(props.view, planetTab), planetSort, planetDesc),
    [props.view, planetTab, planetSort, planetDesc],
  );
  const fleets = useMemo(
    () => sortFleetRows(fleetReportRows(props.view), fleetSort, fleetDesc),
    [props.view, fleetSort, fleetDesc],
  );
  const scores = useMemo(() => [...props.scores].sort((left, right) => sort === "score" ? right.score - left.score : left.name.localeCompare(right.name)), [props.scores, sort]);
  const show = (name: ReportsSection) => section === "all" || section === name;

  function sortPlanets(next: PlanetReportSort) {
    if (planetSort === next) setPlanetDesc((current) => !current);
    else {
      setPlanetSort(next);
      setPlanetDesc(false);
    }
  }

  function sortFleets(next: FleetReportSort) {
    if (fleetSort === next) setFleetDesc((current) => !current);
    else {
      setFleetSort(next);
      setFleetDesc(false);
    }
  }

  return (
    <section className="game-reports" aria-label="Reports">
      <h2>Reports</h2>
      {show("planets") ? (
        <>
          <h3>Planets</h3>
          <div className="game-report-tabs" role="tablist" aria-label="Planet report">
            <button type="button" role="tab" aria-selected={planetTab === "yours"} onClick={() => setPlanetTab("yours")}>Your planets</button>
            <button type="button" role="tab" aria-selected={planetTab === "others"} onClick={() => setPlanetTab("others")}>Other known planets</button>
            <button type="button" role="tab" aria-selected={planetTab === "all"} onClick={() => setPlanetTab("all")}>All known</button>
          </div>
          <div className="game-report-scroll">
            <table className="game-relations game-report-table">
              <thead>
                <tr>
                  <SortHeader label="Name" active={planetSort === "name"} descending={planetDesc} onClick={() => sortPlanets("name")} />
                  <SortHeader label="Owner" active={planetSort === "owner"} descending={planetDesc} onClick={() => sortPlanets("owner")} />
                  <SortHeader label="Hab" active={planetSort === "hab"} descending={planetDesc} onClick={() => sortPlanets("hab")} />
                  <SortHeader label="Population" active={planetSort === "population"} descending={planetDesc} onClick={() => sortPlanets("population")} />
                  <SortHeader label="Ironium" active={planetSort === "ironium"} descending={planetDesc} onClick={() => sortPlanets("ironium")} />
                  <SortHeader label="Boranium" active={planetSort === "boranium"} descending={planetDesc} onClick={() => sortPlanets("boranium")} />
                  <SortHeader label="Germanium" active={planetSort === "germanium"} descending={planetDesc} onClick={() => sortPlanets("germanium")} />
                  <SortHeader label="Mines" active={planetSort === "mines"} descending={planetDesc} onClick={() => sortPlanets("mines")} />
                  <SortHeader label="Factories" active={planetSort === "factories"} descending={planetDesc} onClick={() => sortPlanets("factories")} />
                  <SortHeader label="Defenses" active={planetSort === "defenses"} descending={planetDesc} onClick={() => sortPlanets("defenses")} />
                  <SortHeader label="Starbase" active={planetSort === "starbase"} descending={planetDesc} onClick={() => sortPlanets("starbase")} />
                  <SortHeader label="Queue" active={planetSort === "queue"} descending={planetDesc} onClick={() => sortPlanets("queue")} />
                  <SortHeader label="Scan age" active={planetSort === "scanAge"} descending={planetDesc} onClick={() => sortPlanets("scanAge")} />
                </tr>
              </thead>
              <tbody>
                {planets.map((planet) => (
                  <tr key={planet.id}>
                    <td>
                      <button type="button" className="game-report-row" onClick={() => props.onSelect?.(planet.id)}>{planet.name}</button>
                    </td>
                    <td>{planet.owner}</td>
                    <td className={planet.hab === null ? undefined : planet.habGood ? "planet-hab-good" : "planet-hab-bad"}>{planet.habText}</td>
                    <td>{formatReportNumber(planet.population)}</td>
                    <td>{planet.ironium}</td>
                    <td>{planet.boranium}</td>
                    <td>{planet.germanium}</td>
                    <td>{formatReportNumber(planet.mines)}</td>
                    <td>{formatReportNumber(planet.factories)}</td>
                    <td>{formatReportNumber(planet.defenses)}</td>
                    <td>{planet.starbase}</td>
                    <td>{planet.queue}</td>
                    <td>{planet.scanAge}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
      {show("fleets") ? (
        <>
          <h3>Fleets</h3>
          <table className="game-relations game-report-table">
            <thead>
              <tr>
                <SortHeader label="Fleet" active={fleetSort === "name"} descending={fleetDesc} onClick={() => sortFleets("name")} />
                <SortHeader label="Owner" active={fleetSort === "owner"} descending={fleetDesc} onClick={() => sortFleets("owner")} />
                <SortHeader label="Location" active={fleetSort === "location"} descending={fleetDesc} onClick={() => sortFleets("location")} />
                <SortHeader label="Ships" active={fleetSort === "ships"} descending={fleetDesc} onClick={() => sortFleets("ships")} />
                <SortHeader label="Destination" active={fleetSort === "destination"} descending={fleetDesc} onClick={() => sortFleets("destination")} />
              </tr>
            </thead>
            <tbody>
              {fleets.map((fleet) => (
                <tr key={fleet.id}>
                  <td>
                    <button type="button" className="game-report-row" onClick={() => props.onSelect?.(fleet.id)}>{fleet.name}</button>
                  </td>
                  <td>{fleet.owner}</td>
                  <td>{fleet.location}</td>
                  <td>{formatReportNumber(fleet.ships)}</td>
                  <td>{fleet.destination}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}
      {section === "all" ? (
        <>
          <h3>Designs</h3>
          <ul>
            {props.view.designs.own.map((design) => <li key={design.id}>{design.name}</li>)}
            {props.view.designs.intel.map((design) => <li key={design.id}>{design.name} · intel</li>)}
          </ul>
        </>
      ) : null}
      {show("battles") ? (
        <>
          <h3>Battles</h3>
          {props.view.battles.length === 0 ? <p>No battles in this view.</p> : (
            <ul>
              {props.view.battles.map((battle) => (
                <li key={battle.id}><button type="button" onClick={() => props.onOpenBattle(battle.id)}>{battle.id}</button></li>
              ))}
            </ul>
          )}
        </>
      ) : null}
      {show("scores") ? (
        <>
          <h3>Scores</h3>
          <button type="button" onClick={() => setSort(sort === "name" ? "score" : "name")}>Sort by {sort === "name" ? "score" : "name"}</button>
          <table className="game-relations">
            <thead><tr><th>Player</th><th>Score</th></tr></thead>
            <tbody>
              {scores.map((row) => <tr key={row.num}><td>{row.name}</td><td>{row.score}</td></tr>)}
            </tbody>
          </table>
        </>
      ) : null}
    </section>
  );
}

export function MessagesPanel(props: {
  gameId: string;
  view: PlayerView;
  messages: GameEvent[];
  submitted: boolean;
  selectedIndex?: number;
  onSelect?: (index: number) => void;
  onGo: (id: string) => void;
  onOpenBattle: (id: string) => void;
  onChanged: () => Promise<void>;
}) {
  const [to, setTo] = useState<number | "all">("all");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setError(null);
    try {
      const result = await new GameSession(props.gameId).appendOps([{ op: "sendMessage", toPlayer: to, text }]);
      if (result.rejected.length > 0) {
        setError(result.rejected[0]?.messages[0]?.message ?? "That message was rejected.");
        return;
      }
      setText("");
      await props.onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not send that message.");
    }
  }

  return (
    <section aria-label="Messages">
      <h2>Messages</h2>
      {error ? <p className="planet-error" role="alert">{error}</p> : null}
      {props.messages.length === 0 ? <p>No messages for this year.</p> : (
        <ul className="game-messages">
          {props.messages.map((message, index) => {
            const planetId = typeof message.payload.planetId === "string" ? message.payload.planetId : null;
            const fleetId = typeof message.payload.fleetId === "string" ? message.payload.fleetId : null;
            const battleId = typeof message.payload.battleId === "string" ? message.payload.battleId : null;
            const category = messageCategory(message.type);
            const selected = props.selectedIndex === index;
            return (
              <li
                key={`${message.year}-${message.seq}`}
                className={selected ? "game-message-selected" : undefined}
                aria-current={selected ? "true" : undefined}
                onClick={() => props.onSelect?.(index)}
              >
                <span className={`game-message-icon game-message-icon-${category}`} aria-hidden="true">{MESSAGE_ICON[category]}</span>
                <span>{messageText(message, props.view)}</span>
                {planetId ? <button type="button" onClick={() => props.onGo(planetId)}>Go to planet</button> : null}
                {fleetId ? <button type="button" onClick={() => props.onGo(fleetId)}>Go to fleet</button> : null}
                {battleId ? <button type="button" onClick={() => props.onOpenBattle(battleId)}>Open battle</button> : null}
              </li>
            );
          })}
        </ul>
      )}
      <div className="planet-add">
        <label>
          To
          <select value={String(to)} disabled={props.submitted} onChange={(event) => setTo(event.target.value === "all" ? "all" : Number(event.target.value))}>
            <option value="all">All</option>
            {props.view.players.filter((player) => player.num !== props.view.me.num).map((player) => (
              <option key={player.num} value={player.num}>{player.name}</option>
            ))}
          </select>
        </label>
        <label>
          Mail
          <input value={text} disabled={props.submitted} onChange={(event) => setText(event.target.value)} />
        </label>
        <button type="button" disabled={props.submitted || text.trim() === ""} onClick={() => void send()}>Send mail</button>
      </div>
    </section>
  );
}

function SortHeader(props: { label: string; active: boolean; descending: boolean; onClick: () => void }) {
  return (
    <th aria-sort={props.active ? (props.descending ? "descending" : "ascending") : "none"}>
      <button type="button" onClick={props.onClick}>{props.label}</button>
    </th>
  );
}

export function BattleViewer({ record, onClose }: { record: BattleRecord; onClose: () => void }) {
  return (
    <div className="game-window-overlay">
      <button type="button" onClick={onClose}>Close battle</button>
      <BattleScreen record={record} />
    </div>
  );
}
