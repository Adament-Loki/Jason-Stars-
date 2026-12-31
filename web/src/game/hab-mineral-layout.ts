import {
  ATTRIBUTE_MAX,
  ATTRIBUTE_MIN,
  CONCENTRATION_MAX,
  CONCENTRATION_MIN,
  SURFACE_MAX_KT,
} from "@jason-stars/contracts";

export const HAB_BAND_COLOR = "#2f9e3a";
export const HAB_OUTSIDE_COLOR = "#d03030";
export const IRONIUM_COLOR = "#4c6fff";
export const BORANIUM_COLOR = "#2f9e3a";
export const GERMANIUM_COLOR = "#e6d34a";

export const MINERAL_SCALE_STEPS = [500, SURFACE_MAX_KT, 5000] as const;
export const DEFAULT_MINERAL_SCALE_KT = SURFACE_MAX_KT;

const PERCENT_MIN = 0;
const PERCENT_MAX = 100;
const AXIS_CENTRE = 0;

export type HabAxisLayout = {
  bandLeftPct: number;
  bandWidthPct: number;
  markerPct: number;
  centrePct: number;
  outside: boolean;
  immune: boolean;
};

export function clampPercent(value: number): number {
  return Math.min(PERCENT_MAX, Math.max(PERCENT_MIN, value));
}

/** Position on the inclusive −200..200 environment scale. */
export function attributePercent(value: number): number {
  const span = ATTRIBUTE_MAX - ATTRIBUTE_MIN;
  return clampPercent(((value - ATTRIBUTE_MIN) / span) * PERCENT_MAX);
}

export function habAxisLayout(value: number, lo: number, hi: number, immune: boolean): HabAxisLayout {
  const markerPct = attributePercent(value);
  const centrePct = attributePercent(AXIS_CENTRE);
  if (immune) {
    return {
      bandLeftPct: PERCENT_MIN,
      bandWidthPct: PERCENT_MAX,
      markerPct,
      centrePct,
      outside: false,
      immune: true,
    };
  }
  const left = attributePercent(Math.min(lo, hi));
  const right = attributePercent(Math.max(lo, hi));
  return {
    bandLeftPct: left,
    bandWidthPct: Math.max(0, right - left),
    markerPct,
    centrePct,
    outside: value < Math.min(lo, hi) || value > Math.max(lo, hi),
    immune: false,
  };
}

export function mineralBarPercent(surfaceKt: number, scaleKt: number): number {
  if (scaleKt <= 0) return PERCENT_MIN;
  return clampPercent((surfaceKt / scaleKt) * PERCENT_MAX);
}

/** Concentration 5% sits on the left edge; 100% sits on the right edge. */
export function concentrationPercent(concentration: number): number {
  const span = CONCENTRATION_MAX - CONCENTRATION_MIN;
  return clampPercent(((concentration - CONCENTRATION_MIN) / span) * PERCENT_MAX);
}

export function nextMineralScale(current: number): number {
  const index = MINERAL_SCALE_STEPS.findIndex((step) => step === current);
  const next = MINERAL_SCALE_STEPS[(index + 1) % MINERAL_SCALE_STEPS.length];
  return next ?? DEFAULT_MINERAL_SCALE_KT;
}

export function formatScaleKt(scaleKt: number): string {
  return `${scaleKt.toLocaleString("en-US")} kT`;
}

export function formatMineralReadout(surfaceKt: number, concentration: number): string {
  return `${surfaceKt.toLocaleString("en-US")} kT · ${concentration}%`;
}

export function habTooltip(label: string, value: number, lo: number, hi: number, immune: boolean): string {
  if (immune) return `${label} ${value} · Immune`;
  return `${label} ${value} · your range ${lo} to ${hi}`;
}
