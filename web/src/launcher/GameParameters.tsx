import { useState } from "react";
import {
  buildInitialDiplomacy,
  defaultVictory,
  validateGameSettings,
  type GameConfig,
  type Size,
  type VictoryConditions,
} from "@jason-stars/contracts";
import { navigate } from "../router";
import { clearDraft, universeSummary, type NewGameDraft } from "./draft";
import { playersReady } from "./Players";
import { allianceLines, eventsSummary, teamLines, victorySummary } from "./review";
import { PERSONA_LABELS, seatsForValidation, settingsForDraft, syncSeats } from "./seats";

type VictoryKey = keyof VictoryConditions["enabled"];

const CONDITIONS: { key: VictoryKey; label: string }[] = [
  { key: "ownPlanetsPct", label: "Owns % of planets" },
  { key: "attainTech", label: "Tech level in fields" },
  { key: "exceedScore", label: "Exceeds score" },
  { key: "exceedSecondPlacePct", label: "Exceeds second place by %" },
  { key: "productionCapacityK", label: "Production capacity, thousands" },
  { key: "capitalShips", label: "Capital ships" },
  { key: "highestScoreAfterYears", label: "Highest score after years" },
];

export function GameParameters({
  draft,
  sizes,
  config,
  onChange,
  onCreated,
}: {
  draft: NewGameDraft;
  sizes: Size[];
  config: GameConfig | null;
  onChange: (patch: Partial<NewGameDraft>) => void;
  onCreated: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!config) return <p>Loading game defaults.</p>;

  const defaults = config.victoryDefaults;
  const ranges = config.victoryRanges;
  const victory = draft.victory ?? defaultVictory(config);
  const seats = seatsForValidation({ ...draft, seats: syncSeats(draft.seats, draft.players) });
  const settings = settingsForDraft({ ...draft, victory });
  const problems = validateGameSettings(settings, config);
  const size = sizes.find((item) => item.name === draft.size);
  const teams = teamLines(seats);
  const alliances = allianceLines(seats, draft.computerAlliances);
  const ready = playersReady(draft) && problems.length === 0;

  function setVictory(next: VictoryConditions) {
    onChange({ victory: next });
  }

  function toggle(key: VictoryKey, on: boolean) {
    const enabled = { ...victory.enabled };
    if (!on) delete enabled[key];
    else if (key === "attainTech") enabled.attainTech = { ...defaults.attainTech };
    else enabled[key] = defaults[key];
    setVictory({ ...victory, enabled });
  }

  async function createGame() {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const body = {
        settings,
        seats,
        diplomacy: buildInitialDiplomacy(settings, seats),
      };
      const created = await fetch("/api/games", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!created.ok) {
        const payload = await created.json() as { problems?: { message: string }[] };
        setError(payload.problems?.[0]?.message ?? "Could not create the game.");
        return;
      }
      const game = await created.json() as { id: string };
      const opened = await fetch(`/api/games/${game.id}/open`, { method: "POST" });
      if (!opened.ok) {
        setError("The game was saved but could not be opened.");
        return;
      }
      clearDraft();
      onCreated();
      navigate(`/game/${game.id}`);
    } catch {
      setError("Could not create the game.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="game-parameters">
      <fieldset>
        <legend>Victory conditions</legend>
        {CONDITIONS.map((condition) => {
          const on = victory.enabled[condition.key] !== undefined;
          return (
            <div key={condition.key} className="victory-row">
              <label>
                <input
                  type="checkbox"
                  checked={on}
                  onChange={(event) => toggle(condition.key, event.target.checked)}
                />
                {condition.label}
              </label>
              {condition.key === "attainTech" ? (
                <>
                  <label>
                    Level
                    <input
                      type="number"
                      aria-label="Tech level"
                      disabled={!on}
                      min={ranges.attainTechLevel.min}
                      max={ranges.attainTechLevel.max}
                      value={victory.enabled.attainTech?.level ?? defaults.attainTech.level}
                      onChange={(event) => setVictory({
                        ...victory,
                        enabled: {
                          ...victory.enabled,
                          attainTech: {
                            level: Number(event.target.value),
                            fields: victory.enabled.attainTech?.fields ?? defaults.attainTech.fields,
                          },
                        },
                      })}
                    />
                  </label>
                  <label>
                    Fields
                    <input
                      type="number"
                      aria-label="Tech fields"
                      disabled={!on}
                      min={ranges.attainTechFields.min}
                      max={ranges.attainTechFields.max}
                      value={victory.enabled.attainTech?.fields ?? defaults.attainTech.fields}
                      onChange={(event) => setVictory({
                        ...victory,
                        enabled: {
                          ...victory.enabled,
                          attainTech: {
                            level: victory.enabled.attainTech?.level ?? defaults.attainTech.level,
                            fields: Number(event.target.value),
                          },
                        },
                      })}
                    />
                  </label>
                </>
              ) : (
                <input
                  type="number"
                  aria-label={condition.label}
                  disabled={!on}
                  min={ranges[condition.key].min}
                  max={ranges[condition.key].max}
                  value={typeof victory.enabled[condition.key] === "number" ? victory.enabled[condition.key] : defaults[condition.key]}
                  onChange={(event) => setVictory({
                    ...victory,
                    enabled: { ...victory.enabled, [condition.key]: Number(event.target.value) },
                  })}
                />
              )}
            </div>
          );
        })}
        <label>
          Criteria required
          <input
            type="number"
            min={ranges.criteriaRequired.min}
            max={ranges.criteriaRequired.max}
            value={victory.criteriaRequired}
            onChange={(event) => setVictory({ ...victory, criteriaRequired: Number(event.target.value) })}
          />
        </label>
        <label>
          Minimum years before a winner
          <input
            type="number"
            min={ranges.minYears.min}
            max={ranges.minYears.max}
            value={victory.minYears}
            onChange={(event) => setVictory({ ...victory, minYears: Number(event.target.value) })}
          />
        </label>
        <p>Last team standing is always on.</p>
        {teams.length > 0 ? <p>Team-mates win together.</p> : null}
        <p>Allies do not share victory.</p>
      </fieldset>
      {problems.length > 0 ? <p className="banner" role="alert">{problems[0]?.message}</p> : null}
      {error ? <p className="banner" role="alert">{error}</p> : null}
      <section className="game-review" aria-label="Review">
        <h2>Review</h2>
        <p>{size ? universeSummary(draft.size, size.x, size.maxPlayers, draft.density) : draft.size}</p>
        <p>{eventsSummary(draft.randomEvents)}</p>
        <table>
          <thead>
            <tr><th>Seat</th><th>Race</th><th>Player</th><th>Team</th><th>Alliance</th></tr>
          </thead>
          <tbody>
            {seats.map((seat) => (
              <tr key={seat.num}>
                <td>{seat.num}</td>
                <td>{seat.raceMeta.name}</td>
                <td>{seat.kind === "human" ? "Human" : `AI · ${PERSONA_LABELS[seat.ai?.persona.choice === "custom" ? "balanced" : seat.ai?.persona.choice ?? "balanced"]}`}</td>
                <td>{seat.team ? `Team ${seat.team}` : "None"}</td>
                <td>{seat.alliance ? `Alliance ${seat.alliance}` : "None"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {teams.length > 0 ? <ul>{teams.map((line) => <li key={line}>{line}</li>)}</ul> : <p>No teams.</p>}
        {alliances.length > 0 ? <ul>{alliances.map((line) => <li key={line}>{line}</li>)}</ul> : <p>No starting alliances.</p>}
        <ul>{victorySummary(victory).map((line) => <li key={line}>{line}</li>)}</ul>
        {teams.length > 0 ? <p>Team-mates win together.</p> : null}
      </section>
      <button type="button" disabled={!ready || busy} onClick={() => void createGame()}>Create game</button>
    </div>
  );
}
