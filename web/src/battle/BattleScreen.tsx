import { useEffect, useMemo, useState } from "react";
import { foldRecord, lastSeq, type BattleRecord } from "@jason-stars/contracts";
import "./battle.css";

const SPEEDS = [0.5, 1, 2, 4];

export function BattleScreen({ record }: { record: BattleRecord }) {
  const end = lastSeq(record);
  const [seq, setSeq] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const folded = useMemo(() => foldRecord(record, seq), [record, seq]);
  const events = useMemo(() => record.rounds.log.flatMap((round) => round.events.map((event) => ({ round: round.round, event }))), [record]);
  const disabledWeapons = record.tokens.flatMap((token) => token.weapons.filter((weapon) => weapon.disabled).map((weapon) => `${token.designName} ${weapon.componentId}`));

  useEffect(() => {
    if (!playing) return undefined;
    const timer = setInterval(() => {
      setSeq((current) => {
        if (current >= end) {
          setPlaying(false);
          return current;
        }
        return current + 1;
      });
    }, 400 / speed);
    return () => clearInterval(timer);
  }, [playing, speed, end]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return;
      if (event.key === " ") {
        event.preventDefault();
        setPlaying((value) => !value);
      } else if (event.key === "ArrowRight" && event.shiftKey) stepRound(1);
      else if (event.key === "ArrowLeft" && event.shiftKey) stepRound(-1);
      else if (event.key === "ArrowRight") setSeq((current) => Math.min(end, current + 1));
      else if (event.key === "ArrowLeft") setSeq((current) => Math.max(0, current - 1));
      else if (event.key === "Home") setSeq(0);
      else if (event.key === "End") setSeq(end);
      else if (event.key === "+" || event.key === "=") setSpeed((current) => SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(current) + 1)] ?? 4);
      else if (event.key === "-" || event.key === "_") setSpeed((current) => SPEEDS[Math.max(0, SPEEDS.indexOf(current) - 1)] ?? 0.5);
      else if (event.key === "Escape") setPlaying(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [end, record, folded.round]);

  function stepRound(direction: number) {
    const rounds = record.rounds.log.map((entry) => entry.round);
    const current = folded.round;
    const next = direction > 0 ? rounds.find((round) => round > current) : [...rounds].reverse().find((round) => round < current);
    if (next === undefined) {
      setSeq(direction > 0 ? end : 0);
      return;
    }
    const entry = record.rounds.log.find((item) => item.round === next);
    const last = entry?.events.at(-1)?.seq ?? 0;
    setSeq(direction > 0 ? last : (record.rounds.log.find((item) => item.round === next)?.events[0]?.seq ?? 0) - 1);
  }

  const occupied = new Map<string, (typeof folded.tokens)[number][]>();
  for (const token of folded.tokens) {
    if (token.gone === "retreated") continue;
    const key = `${token.x},${token.y}`;
    const list = occupied.get(key) ?? [];
    list.push(token);
    occupied.set(key, list);
  }

  return (
    <div className="battle-screen">
      {record.banner ? <p className="battle-banner">{record.banner}</p> : null}
      {disabledWeapons.length > 0 ? <p className="battle-disabled">{disabledWeapons.join(", ")} cannot fire.</p> : null}
      <section className="battle-stage" aria-label="Battle board">
        <div className="battle-board" role="img" aria-label={`${record.board.width} by ${record.board.height} battle board, round ${folded.round}`}>
          {Array.from({ length: record.board.width * record.board.height }, (_, index) => {
            const x = index % record.board.width;
            const y = Math.floor(index / record.board.width);
            const tokens = occupied.get(`${x},${y}`) ?? [];
            return (
              <div key={`${x}-${y}`} className="battle-cell">
                {tokens.slice(0, 1).map((token) => {
                  const player = record.players.find((item) => item.num === token.player);
                  return (
                    <div
                      key={token.id}
                      className={token.gone === "destroyed" ? "battle-token gone" : "battle-token"}
                      style={{ background: player?.color ?? (token.player === 1 ? "#8eb6ff" : "#ff8e8e") }}
                      title={`${token.designName} ×${token.quantity}`}
                    >
                      {token.quantity}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
        <div className="battle-controls">
          <button type="button" onClick={() => setSeq(0)}>Start</button>
          <button type="button" onClick={() => stepRound(-1)}>Round back</button>
          <button type="button" onClick={() => setSeq((current) => Math.max(0, current - 1))}>Phase back</button>
          <button type="button" aria-pressed={playing} onClick={() => setPlaying((value) => !value)}>{playing ? "Pause" : "Play"}</button>
          <button type="button" onClick={() => setSeq((current) => Math.min(end, current + 1))}>Phase forward</button>
          <button type="button" onClick={() => stepRound(1)}>Round forward</button>
          <button type="button" onClick={() => setSeq(end)}>End</button>
          {SPEEDS.map((value) => (
            <button key={value} type="button" aria-pressed={speed === value} onClick={() => setSpeed(value)}>{value}×</button>
          ))}
        </div>
        <label>
          Scrubber
          <input
            type="range"
            min={0}
            max={Math.max(1, record.rounds.max)}
            value={folded.round}
            aria-valuetext={`round ${folded.round} of ${record.rounds.max}`}
            onChange={(event) => {
              const round = Number(event.target.value);
              const entry = record.rounds.log.find((item) => item.round === round);
              setSeq(entry?.events.at(-1)?.seq ?? 0);
            }}
          />
        </label>
      </section>
      <aside className="battle-side" aria-label="Battle report">
        <h2>Round {folded.round} / {record.rounds.max}</h2>
        <p>{record.result.endReason} · seed {record.seed}</p>
        <ul className="battle-log">
          {events.filter((item) => item.event.seq <= seq).slice(-12).map((item) => (
            <li key={item.event.seq}>{labelEvent(item.round, item.event)}</li>
          ))}
        </ul>
        <div className="battle-summary">
          {record.players.map((player) => {
            const result = record.result.byPlayer[String(player.num)];
            return (
              <p key={player.num}>
                {player.name}: lost {result?.shipsLost ?? 0}, retreated {result?.shipsRetreated ?? 0}
              </p>
            );
          })}
        </div>
      </aside>
    </div>
  );
}

function labelEvent(round: number, event: BattleRecord["rounds"]["log"][number]["events"][number]): string {
  if (event.type === "move") return `R${round} token ${event.token} moves to ${event.to[0]},${event.to[1]}`;
  if (event.type === "beam" || event.type === "torpedo") return `R${round} token ${event.token} hits ${event.target} for ${event.armorDmg} armour`;
  if (event.type === "destroyed") return `R${round} token ${event.token} destroyed`;
  if (event.type === "retreated") return `R${round} token ${event.token} retreated`;
  if (event.type === "tacticChange") return `R${round} token ${event.token} switches to ${event.to}`;
  if (event.type === "decision") return `R${round} token ${event.token} chooses ${event.chosenTarget}: ${event.reason}`;
  if (event.type === "shieldRegen") return `R${round} token ${event.token} regenerates shields`;
  return `R${round} ${event.type}`;
}
