import { useState } from "react";
import {
  HOMEWORLD_START_POP,
  HOMEWORLD_YEARS,
  LRTS,
  PRTS_BY_ID,
  axisCentre,
  ninetyPercentYear,
  planetHabitability,
  populationModifiers,
  projectHomeworld,
  type HomeworldYear,
  type PrtId,
  type Race,
} from "@jason-stars/engine/race";

const WIDTH = 720;
const HEIGHT = 200;
const PAD_LEFT = 72;
const PAD_RIGHT = 16;
const PAD_TOP = 16;
const PAD_BOTTOM = 32;
const DETAIL_YEARS = [0, 10, 20, 30, 40, 50];
const READOUT_YEARS = [10, 25, 50];

function formatColonists(value: number): string {
  return value.toLocaleString("en-US");
}

function shortCount(value: number): string {
  if (value >= 1_000_000 && value % 100_000 === 0) return `${value / 1_000_000}M`;
  if (value >= 10_000 && value % 1_000 === 0) return `${value / 1_000}k`;
  return formatColonists(value);
}

function modifierName(id: string): string {
  if (Object.hasOwn(PRTS_BY_ID, id)) return PRTS_BY_ID[id as PrtId].name;
  return LRTS.find((row) => row.id === id)?.name ?? id;
}

function edgeHabitability(race: Race): number {
  return planetHabitability(race, [
    race.lo[0] ?? 0,
    race.imm[1] ? 100 : axisCentre(race.lo[1] ?? 0, race.hi[1] ?? 0),
    race.imm[2] ? 100 : axisCentre(race.lo[2] ?? 0, race.hi[2] ?? 0),
  ]);
}

function xAt(year: number): number {
  return PAD_LEFT + ((WIDTH - PAD_LEFT - PAD_RIGHT) * year) / HOMEWORLD_YEARS;
}

function yAt(pop: number, yMax: number): number {
  return PAD_TOP + (HEIGHT - PAD_TOP - PAD_BOTTOM) * (1 - pop / yMax);
}

export function PopulationGraph({ race }: { race: Race }) {
  const [mode, setMode] = useState<"homeworld" | "edge" | "preview">("homeworld");
  const [custom, setCustom] = useState(40);
  const edge = edgeHabitability(race);
  const shownHab = mode === "edge" ? edge : custom;
  const series = projectHomeworld({
    race,
    years: HOMEWORLD_YEARS,
    startPop: HOMEWORLD_START_POP,
    habitability: shownHab,
    startMode: mode === "homeworld" ? "homeworld" : "preview",
  });
  const factors = populationModifiers(race);
  const maxPop = series[0]?.maxPop ?? 0;
  const yMax = Math.max(maxPop, ...series.map((row) => row.pop), 1);
  const reached = ninetyPercentYear(series);
  const line = series.map((row) => `${xAt(row.year).toFixed(1)},${yAt(row.pop, yMax).toFixed(1)}`).join(" ");
  const maxY = yAt(maxPop, yMax).toFixed(1);

  function rowAt(year: number): HomeworldYear {
    return series.find((row) => row.year === year) ?? { year, pop: 0, maxPop };
  }

  return (
    <section className="pop-graph" aria-labelledby="homeworld-population">
      <h3 id="homeworld-population">Homeworld population</h3>
      <fieldset className="pop-preview">
        <legend>World shown on the graph</legend>
        <label>
          <input type="radio" name="pop-world" checked={mode === "homeworld"} onChange={() => setMode("homeworld")} />
          Homeworld (100%)
        </label>
        <label>
          <input type="radio" name="pop-world" checked={mode === "edge"} onChange={() => setMode("edge")} />
          Edge of your grav range
        </label>
        <label>
          <input
            type="radio"
            name="pop-world"
            checked={mode === "preview"}
            onChange={() => setMode("preview")}
          />
          Custom percent
        </label>
        <input
          type="number"
          aria-label="Preview habitability"
          min={-50}
          max={100}
          value={custom}
          onChange={(event) => {
            const parsed = Number(event.target.value);
            if (!Number.isInteger(parsed)) return;
            setCustom(Math.min(100, Math.max(-50, parsed)));
            setMode("preview");
          }}
        />
        <span>%</span>
      </fieldset>
      <p className="pop-showing">
        {mode === "homeworld"
          ? "Showing the homeworld at 100%."
          : `Showing ${shownHab}% habitability.`}
      </p>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label="Homeworld population over 50 years">
        <line className="pop-axis" x1={PAD_LEFT} y1={PAD_TOP} x2={PAD_LEFT} y2={HEIGHT - PAD_BOTTOM} />
        <line className="pop-axis" x1={PAD_LEFT} y1={HEIGHT - PAD_BOTTOM} x2={WIDTH - PAD_RIGHT} y2={HEIGHT - PAD_BOTTOM} />
        <line className="pop-max" x1={xAt(0)} y1={maxY} x2={xAt(HOMEWORLD_YEARS)} y2={maxY} />
        <polyline className="pop-line" points={line} />
        {[0, Math.round(yMax / 2), yMax].map((tick) => (
          <text key={tick} x={PAD_LEFT - 8} y={yAt(tick, yMax) + 4} textAnchor="end">
            {shortCount(tick)}
          </text>
        ))}
        {DETAIL_YEARS.map((year) => (
          <text key={year} x={xAt(year)} y={HEIGHT - 10} textAnchor="middle">
            {year}
          </text>
        ))}
      </svg>
      {factors.applied.length > 0 ? (
        <ul className="pop-legend">
          {factors.applied.map((row) => (
            <li key={row.id}>
              {modifierName(row.id)}: {row.note}
            </li>
          ))}
        </ul>
      ) : (
        <p className="pop-legend">No population modifiers.</p>
      )}
      <p className="pop-caption">For situational awareness only. This graph does not change race points.</p>
      <dl className="pop-readouts">
        {READOUT_YEARS.map((year) => (
          <div key={year}>
            <dt>Year {year}</dt>
            <dd data-readout={year}>{formatColonists(rowAt(year).pop)}</dd>
          </div>
        ))}
        <div>
          <dt>90% of maximum</dt>
          <dd data-readout="ninety">{reached === null ? "not within 50 years" : `year ${reached}`}</dd>
        </div>
      </dl>
      <table className="pop-years">
        <caption>Homeworld population by year</caption>
        <thead>
          <tr>
            <th scope="col">Year</th>
            <th scope="col">Colonists</th>
            <th scope="col">Maximum</th>
          </tr>
        </thead>
        <tbody>
          {DETAIL_YEARS.map((year) => {
            const row = rowAt(year);
            return (
              <tr key={year}>
                <th scope="row">{year}</th>
                <td data-pop={year}>{formatColonists(row.pop)}</td>
                <td data-max={year}>{formatColonists(row.maxPop)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
