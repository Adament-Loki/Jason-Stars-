import { useState } from "react";
import { DENSITIES, PLAYER_POSITIONS, SEED_MAX, type Density, type PlayerPositions, type Size, type SizeName } from "@jason-stars/contracts";
import { RandomEventsEditor } from "../events/RandomEventsEditor";
import { NAME_MAX, universeSummary, type NewGameDraft } from "./draft";

const SIZE_LABELS: Record<SizeName, string> = {
  small: "Small",
  medium: "Medium",
  large: "Large",
  huge: "Huge",
};

const DENSITY_LABELS: Record<Density, string> = {
  sparse: "Sparse",
  normal: "Normal",
  dense: "Dense",
  packed: "Packed",
};

const POSITION_LABELS: Record<PlayerPositions, string> = {
  close: "Close",
  moderate: "Moderate",
  farther: "Farther",
  distant: "Distant",
};

export function GameEditor({
  draft,
  sizes,
  onChange,
}: {
  draft: NewGameDraft;
  sizes: Size[];
  onChange: (patch: Partial<NewGameDraft>) => void;
}) {
  const selected = sizes.find((size) => size.name === draft.size) ?? sizes[0];
  const cap = selected?.maxPlayers ?? 1;
  const [seedText, setSeedText] = useState(String(draft.seed));

  function randomSeed() {
    const bytes = new Uint32Array(1);
    crypto.getRandomValues(bytes);
    const seed = bytes[0] ?? 0;
    setSeedText(String(seed));
    onChange({ seed });
  }

  return (
    <div className="game-editor">
      <label>
        Game name
        <input
          value={draft.name}
          maxLength={NAME_MAX}
          onChange={(event) => onChange({ name: event.target.value })}
        />
      </label>
      <fieldset>
        <legend>Universe size</legend>
        <div className="choice-row">
          {sizes.map((size) => (
            <label key={size.name}>
              <input
                type="radio"
                name="universe-size"
                checked={draft.size === size.name}
                onChange={() => onChange({
                  size: size.name,
                  players: Math.min(draft.players, size.maxPlayers),
                })}
              />
              {SIZE_LABELS[size.name]} · {size.x.toLocaleString("en-US")} ly · up to {size.maxPlayers}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Density</legend>
        <div className="choice-row">
          {DENSITIES.map((density) => (
            <label key={density}>
              <input
                type="radio"
                name="density"
                checked={draft.density === density}
                onChange={() => onChange({ density })}
              />
              {DENSITY_LABELS[density]}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Player positions</legend>
        <div className="choice-row">
          {PLAYER_POSITIONS.map((playerPositions) => (
            <label key={playerPositions}>
              <input
                type="radio"
                name="player-positions"
                checked={draft.playerPositions === playerPositions}
                onChange={() => onChange({ playerPositions })}
              />
              {POSITION_LABELS[playerPositions]}
            </label>
          ))}
        </div>
      </fieldset>
      <label>
        Number of players
        <input
          type="number"
          min={1}
          max={cap}
          value={draft.players}
          onChange={(event) => onChange({ players: Number(event.target.value) })}
        />
      </label>
      <div className="seed-row">
        <label>
          Seed
          <input
            value={seedText}
            inputMode="numeric"
            onChange={(event) => {
              const text = event.target.value;
              setSeedText(text);
              const trimmed = text.trim();
              if (!/^\d+$/.test(trimmed)) {
                onChange({ seed: Number.NaN });
                return;
              }
              onChange({ seed: Number(trimmed) });
            }}
          />
        </label>
        <button type="button" onClick={randomSeed}>Random</button>
        <button type="button" onClick={() => void navigator.clipboard.writeText(String(draft.seed))}>Copy</button>
      </div>
      <p className="editor-summary">
        {selected ? universeSummary(selected.name, selected.x, selected.maxPlayers, draft.density) : "Loading sizes."}
      </p>
      <fieldset>
        <legend>Options</legend>
        <Option
          label="Public player scores"
          help="Every player can see the score sheet."
          checked={draft.publicPlayerScores}
          onChange={(publicPlayerScores) => onChange({ publicPlayerScores })}
        />
        <Option
          label="Computer players form alliances"
          help="AI players not on a team start as friends; they can break it later."
          checked={draft.computerAlliances}
          onChange={(computerAlliances) => onChange({ computerAlliances })}
        />
        <Option
          label="Slower tech advances"
          help="Research costs more, so tech levels arrive later."
          checked={draft.slowTech}
          onChange={(slowTech) => onChange({ slowTech })}
        />
        <Option
          label="Accelerated start"
          help="Each player begins with extra starting resources."
          checked={draft.accelerated}
          onChange={(accelerated) => onChange({ accelerated })}
        />
        <Option
          label="Maximum minerals (beginner)"
          help="Homeworlds start with the richest mineral concentrations."
          checked={draft.maxMinerals}
          onChange={(maxMinerals) => onChange({ maxMinerals })}
        />
      </fieldset>
      <section>
        <h2>Random events</h2>
        <RandomEventsEditor settings={draft.randomEvents} onChange={(randomEvents) => onChange({ randomEvents })} />
      </section>
      <p className="launcher-hint">Seed must be a whole number from 0 to {SEED_MAX}.</p>
    </div>
  );
}

function Option({
  label,
  help,
  checked,
  onChange,
}: {
  label: string;
  help: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="option-row">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>
        {label}
        <small>{help}</small>
      </span>
    </label>
  );
}
