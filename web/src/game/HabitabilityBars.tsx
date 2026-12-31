import type { Env } from "@jason-stars/contracts";
import {
  HAB_BAND_COLOR,
  HAB_OUTSIDE_COLOR,
  habAxisLayout,
  habTooltip,
} from "./hab-mineral-layout";

const AXES = [
  { label: "Gravity", key: "grav" },
  { label: "Temperature", key: "temp" },
  { label: "Radiation", key: "rad" },
] as const;

export type RaceHabRange = {
  lo: [number, number, number];
  hi: [number, number, number];
  immune: [boolean, boolean, boolean];
};

export function HabitabilityBars({ env, range }: { env: Env; range: RaceHabRange }) {
  return (
    <div className="hab-bars" aria-label="Habitability bars">
      {AXES.map((axis, index) => {
        const value = env[axis.key];
        const lo = range.lo[index] ?? 0;
        const hi = range.hi[index] ?? 0;
        const immune = range.immune[index] === true;
        const layout = habAxisLayout(value, lo, hi, immune);
        const tip = habTooltip(axis.label, value, lo, hi, immune);
        return (
          <div
            key={axis.key}
            className={`meter-row hab-bar-row${layout.outside ? " hab-bar-outside" : ""}`}
            tabIndex={0}
            aria-label={tip}
          >
            <span className="meter-label">
              {axis.label}
              {layout.immune ? <span className="hab-immune">Immune</span> : null}
              {layout.outside ? <span className="hab-outside-mark">Outside</span> : null}
            </span>
            <div className="meter-track hab-track" style={{ background: layout.immune ? HAB_BAND_COLOR : HAB_OUTSIDE_COLOR }}>
              <span
                className="hab-band"
                style={{ left: `${layout.bandLeftPct}%`, width: `${layout.bandWidthPct}%`, background: HAB_BAND_COLOR }}
              />
              <span className="meter-zero hab-centre" style={{ left: `${layout.centrePct}%` }} />
              <span
                className={`meter-diamond${layout.outside ? " hab-marker-outside" : ""}`}
                style={{ left: `${layout.markerPct}%`, borderColor: layout.outside ? HAB_OUTSIDE_COLOR : HAB_BAND_COLOR }}
              />
            </div>
            <span className="hab-bar-value">{value}</span>
            <span className="meter-tip" role="tooltip">{tip}</span>
          </div>
        );
      })}
    </div>
  );
}

export function raceHabRange(raceSpec: Record<string, unknown>): RaceHabRange | null {
  const lo = tripleNumbers(raceSpec.habLo);
  const hi = tripleNumbers(raceSpec.habHi);
  const immune = tripleFlags(raceSpec.immune);
  if (!lo || !hi || !immune) return null;
  return { lo, hi, immune };
}

function tripleNumbers(value: unknown): [number, number, number] | null {
  if (!Array.isArray(value) || value.length !== 3) return null;
  const nums = value.map((item) => Number(item));
  if (nums.some((item) => !Number.isFinite(item))) return null;
  return [nums[0]!, nums[1]!, nums[2]!];
}

function tripleFlags(value: unknown): [boolean, boolean, boolean] | null {
  if (!Array.isArray(value) || value.length !== 3) return null;
  return [value[0] === true, value[1] === true, value[2] === true];
}
