import type { PlayerView } from "@jason-stars/contracts";
import { raceHabRange } from "./HabitabilityBars";
import { HOTKEY_HELP } from "./hotkeys";

export function ShortcutHelp({ onClose }: { onClose: () => void }) {
  return (
    <div className="game-hotkey-sheet" role="dialog" aria-label="Shortcut help">
      <header>
        <h2>Shortcuts</h2>
        <button type="button" onClick={onClose}>Close</button>
      </header>
      <ul>
        {HOTKEY_HELP.map((row) => (
          <li key={row.keys}><strong>{row.keys}</strong> {row.action}</li>
        ))}
      </ul>
    </div>
  );
}

export function RaceSummary({ view, onClose }: { view: PlayerView; onClose: () => void }) {
  const race = view.me.race;
  const range = raceHabRange(view.me.raceSpec);
  const prt = textField(race.prt) ?? textField(view.me.raceSpec.prt) ?? "Unknown";
  const lrts = listField(race.lrts).length > 0 ? listField(race.lrts) : listField(view.me.raceSpec.lrts);
  const growth = numberField(race.growth);
  return (
    <div className="game-hotkey-sheet" role="dialog" aria-label="Race summary">
      <header>
        <h2>Your race</h2>
        <button type="button" onClick={onClose}>Close</button>
      </header>
      <p>Primary trait: {prt}</p>
      <p>Lesser traits: {lrts.length > 0 ? lrts.join(", ") : "None"}</p>
      {range ? (
        <p>
          Habitable range: gravity {axisText(range.lo[0], range.hi[0], range.immune[0])},
          temperature {axisText(range.lo[1], range.hi[1], range.immune[1])},
          radiation {axisText(range.lo[2], range.hi[2], range.immune[2])}
        </p>
      ) : <p>Habitable range: unknown</p>}
      <p>Growth: {growth === null ? "Unknown" : `${growth}%`}</p>
      <p>Economy: {economyText(race)}</p>
    </div>
  );
}

export function FindBox({
  query,
  onQuery,
  onSubmit,
  onClose,
}: {
  query: string;
  onQuery: (value: string) => void;
  onSubmit: () => void;
  onClose: () => void;
}) {
  return (
    <div className="game-hotkey-sheet game-find" role="dialog" aria-label="Find">
      <label>
        Find a planet or fleet
        <input
          autoFocus
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              onSubmit();
            }
            if (event.key === "Escape") {
              event.preventDefault();
              onClose();
            }
          }}
        />
      </label>
    </div>
  );
}

export function SubmitConfirm({ onConfirm, onClose }: { onConfirm: () => void; onClose: () => void }) {
  return (
    <div className="game-hotkey-sheet" role="dialog" aria-label="Submit turn">
      <p>Submit this turn?</p>
      <button type="button" onClick={onConfirm}>Submit turn</button>
      <button type="button" onClick={onClose}>Cancel</button>
    </div>
  );
}

function textField(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function listField(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function numberField(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function axisText(lo: number, hi: number, immune: boolean): string {
  return immune ? "Immune" : `${lo} to ${hi}`;
}

function economyText(race: Record<string, unknown>): string {
  const parts = [
    numberField(race.col) !== null ? `colonists ${race.col}` : null,
    numberField(race.fout) !== null ? `factory output ${race.fout}` : null,
    numberField(race.fcost) !== null ? `factory cost ${race.fcost}` : null,
    numberField(race.fop) !== null ? `factory operate ${race.fop}` : null,
    numberField(race.mout) !== null ? `mine output ${race.mout}` : null,
    numberField(race.mcost) !== null ? `mine cost ${race.mcost}` : null,
    numberField(race.mop) !== null ? `mine operate ${race.mop}` : null,
  ].filter((item): item is string => item !== null);
  return parts.length > 0 ? parts.join(", ") : "Unknown";
}
