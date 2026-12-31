import { useMemo, useState } from "react";
import type { GameEvent, PlayerView } from "@jason-stars/contracts";
import type { BattleRecord } from "@jason-stars/contracts";
import { BattleScreen } from "../battle/BattleScreen";
import { GameSession } from "./GameSession";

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
      {message ? <p className="planet-error" role="alert">{message}</p> : null}
      <table className="game-relations">
        <thead><tr><th>Player</th><th>Relation</th></tr></thead>
        <tbody>
          {props.view.players.filter((player) => player.num !== props.view.me.num).map((player) => {
            const relation = props.view.me.relations[String(player.num)] ?? "neutral";
            const teamLocked = locked.has(player.num);
            return (
              <tr key={player.num}>
                <td>{player.name}</td>
                <td>
                  {teamLocked ? <span>{relation} · team locked</span> : (
                    <select
                      aria-label={`Relation with ${player.name}`}
                      value={relation}
                      disabled={props.submitted}
                      onChange={(event) => void setRelation(player.num, event.target.value as "friend" | "neutral" | "enemy")}
                    >
                      <option value="friend">Friend</option>
                      <option value="neutral">Neutral</option>
                      <option value="enemy">Enemy</option>
                    </select>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

export type ReportsSection = "all" | "planets" | "fleets" | "battles" | "scores";

export function ReportsPanel(props: {
  view: PlayerView;
  scores: { num: number; name: string; score: number; status: string }[];
  onOpenBattle: (id: string) => void;
  section?: ReportsSection;
}) {
  const section = props.section ?? "all";
  const [sort, setSort] = useState<"name" | "score">("name");
  const planets = useMemo(() => [...props.view.planets].sort((left, right) => left.name.localeCompare(right.name)), [props.view.planets]);
  const scores = useMemo(() => [...props.scores].sort((left, right) => sort === "score" ? right.score - left.score : left.name.localeCompare(right.name)), [props.scores, sort]);
  const show = (name: ReportsSection) => section === "all" || section === name;

  return (
    <section className="game-reports" aria-label="Reports">
      <h2>Reports</h2>
      {show("planets") ? (
        <>
          <h3>Planets</h3>
          <table className="game-relations">
            <thead><tr><th>Name</th><th>Owner</th></tr></thead>
            <tbody>
              {planets.filter((planet) => planet.owned).map((planet) => <tr key={planet.id}><td>{planet.name}</td><td>You</td></tr>)}
              {planets.filter((planet) => !planet.owned).map((planet) => <tr key={planet.id}><td>{planet.name}</td><td>{planet.intel?.ownerKnown ? String(planet.intel.owner ?? "none") : "unknown"}</td></tr>)}
            </tbody>
          </table>
        </>
      ) : null}
      {show("fleets") ? (
        <>
          <h3>Fleets</h3>
          <table className="game-relations">
            <thead><tr><th>Fleet</th><th>Owner</th></tr></thead>
            <tbody>
              {props.view.fleets.map((fleet) => (
                <tr key={fleet.id}><td>{fleet.owned ? fleet.name : "Seen fleet"}</td><td>{fleet.owned ? "You" : fleet.owner}</td></tr>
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
            const label = typeof message.payload.text === "string" ? message.payload.text : message.type;
            const selected = props.selectedIndex === index;
            return (
              <li
                key={`${message.year}-${message.seq}`}
                className={selected ? "game-message-selected" : undefined}
                aria-current={selected ? "true" : undefined}
                onClick={() => props.onSelect?.(index)}
              >
                {label}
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

export function BattleViewer({ record, onClose }: { record: BattleRecord; onClose: () => void }) {
  return (
    <div className="game-window-overlay">
      <button type="button" onClick={onClose}>Close battle</button>
      <BattleScreen record={record} />
    </div>
  );
}
