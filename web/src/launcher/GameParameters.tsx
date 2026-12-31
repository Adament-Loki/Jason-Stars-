import {
  defaultVictory,
  validateGameSettings,
  type GameConfig,
  type Size,
  type VictoryConditions,
} from "@jason-stars/contracts";
import { universeSummary, type NewGameDraft } from "./draft";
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
  loading,
  error,
  createError,
  onRetry,
  onChange,
}: {
  draft: NewGameDraft;
  sizes: Size[];
  config: GameConfig | null;
  loading: boolean;
  error: string | null;
  createError: string | null;
  onRetry: () => void;
  onChange: (patch: Partial<NewGameDraft>) => void;
}) {
  if (!config) {
    return (
      <div className="game-parameters">
        {error ? (
          <>
            <p className="banner" role="alert">{error}</p>
            <button type="button" onClick={onRetry}>Retry</button>
          </>
        ) : (
          <p>{loading ? "Loading game defaults." : "Game defaults are unavailable."}</p>
        )}
      </div>
    );
  }

  const defaults = config.victoryDefaults;
  const ranges = config.victoryRanges;
  const victory = draft.victory ?? defaultVictory(config);
  const seats = seatsForValidation({ ...draft, seats: syncSeats(draft.seats, draft.players) });
  const problems = validateGameSettings(settingsForDraft({ ...draft, victory }), config);
  const size = sizes.find((item) => item.name === draft.size);
  const teams = teamLines(seats);
  const alliances = allianceLines(seats, draft.computerAlliances);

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
      {createError ? <p className="banner" role="alert">{createError}</p> : null}
      <section className="game-review" aria-label="Review">
        <h2>Review</h2>
        <div className="review-cards">
          <article className="review-card">
            <h3>Universe</h3>
            <p>{size ? universeSummary(draft.size, size.x, size.maxPlayers, draft.density) : draft.size}</p>
            <p>{eventsSummary(draft.randomEvents)}</p>
          </article>
          <article className="review-card">
            <h3>Victory</h3>
            <ul>{victorySummary(victory).map((line) => <li key={line}>{line}</li>)}</ul>
            {teams.length > 0 ? <p>Team-mates win together.</p> : null}
          </article>
          <article className="review-card review-card-players">
            <h3>Players</h3>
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
          </article>
        </div>
      </section>
    </div>
  );
}
