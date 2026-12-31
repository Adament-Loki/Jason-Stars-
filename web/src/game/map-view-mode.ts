import { CONCENTRATION_MAX, SURFACE_MAX_KT } from "@jason-stars/contracts";
import { zoomFactor } from "../map-zoom";
import { BORANIUM_COLOR, GERMANIUM_COLOR, IRONIUM_COLOR } from "./hab-mineral-layout";
import type { PlanetStatus } from "./planet-info";

export const MAP_VIEW_KEY = "js.map.view.v1";

export const MAP_VIEW_MODES = ["normal", "surface", "concentration", "value", "population", "noinfo"] as const;
export type MapViewMode = (typeof MAP_VIEW_MODES)[number];

export const MAP_VIEW_ITEMS: { id: MapViewMode; label: string }[] = [
  { id: "normal", label: "Normal" },
  { id: "surface", label: "Surface minerals" },
  { id: "concentration", label: "Mineral concentration" },
  { id: "value", label: "Planet value" },
  { id: "population", label: "Population" },
  { id: "noinfo", label: "No player info" },
];

/** Names turn on once the map is zoomed in past this multiple of the fit scale. */
export const NAME_ZOOM_ON_FACTOR = 1.35;
export const NAME_FONT_PX = 11;
export const NAME_OFFSET_X = 8;
export const NAME_COLOR = "#d7e4ff";

export const VALUE_HAB_SPAN = 100;
export const VALUE_RADIUS_MIN = 2.4;
export const VALUE_RADIUS_MAX = 9;
export const VALUE_GOOD_COLOR = "#3dcc6a";
export const VALUE_BAD_COLOR = "#e05555";

export const POP_FOR_MAX_RADIUS = 1_000_000;
export const POP_RADIUS_MIN = 2;
export const POP_RADIUS_MAX = 10;
export const UNINHABITED_COLOR = "#8b95a8";
export const FRIEND_COLOR = "#7ddea0";
export const NEUTRAL_COLOR = "#e6d34a";
export const ENEMY_COLOR = "#f0a0a0";

export const MINERAL_BAR_WIDTH = 3;
export const MINERAL_BAR_GAP = 1.5;
export const MINERAL_BAR_MAX_HEIGHT = 12;
export const MINERAL_BAR_MIN_HEIGHT = 2;
export const MINERAL_BAR_OFFSET = 8;
export const MINERAL_NAME_GAP = 4;
export const SURFACE_BAR_MAX_KT = SURFACE_MAX_KT;
export const CONCENTRATION_BAR_MAX = CONCENTRATION_MAX;

export const SCANNED_COLOR = "#f5f8ff";
export const CONTACT_COLOR = "#6d788c";
export const NOINFO_COLOR = "#5c677a";
export const OWNED_FALLBACK_COLOR = "#8eb6ff";
export const OWNED_RING_PAD = 3.5;

export type MapRelation = "self" | "friend" | "neutral" | "enemy";

export type PlanetDisplay = {
  status: PlanetStatus;
  name: string;
  ownerColor: string | null;
  owned: boolean;
  relation: MapRelation | null;
  hab: number | null;
  surface: { ironium: number; boranium: number; germanium: number } | null;
  conc: { ironium: number; boranium: number; germanium: number } | null;
  population: number | null;
};

export type MineralBar = {
  color: string;
  height: number;
};

export function isMapViewMode(value: unknown): value is MapViewMode {
  return typeof value === "string" && (MAP_VIEW_MODES as readonly string[]).includes(value);
}

export function readMapView(): MapViewMode {
  try {
    const raw = localStorage.getItem(MAP_VIEW_KEY);
    return isMapViewMode(raw) ? raw : "normal";
  } catch {
    return "normal";
  }
}

export function writeMapView(mode: MapViewMode): void {
  localStorage.setItem(MAP_VIEW_KEY, mode);
}

export function namesVisible(scale: number, fitScale: number): boolean {
  return zoomFactor(scale, fitScale) >= NAME_ZOOM_ON_FACTOR;
}

export function knownForNames(status: PlanetStatus): boolean {
  return status === "owned" || status === "scanned" || status === "contact";
}

export function scannedKnown(status: PlanetStatus): boolean {
  return status === "owned" || status === "scanned";
}

export function valueRadius(hab: number): number {
  const t = Math.min(1, Math.abs(hab) / VALUE_HAB_SPAN);
  return VALUE_RADIUS_MIN + (VALUE_RADIUS_MAX - VALUE_RADIUS_MIN) * t;
}

export function populationRadius(population: number): number {
  const t = Math.min(1, Math.sqrt(Math.max(0, population) / POP_FOR_MAX_RADIUS));
  return POP_RADIUS_MIN + (POP_RADIUS_MAX - POP_RADIUS_MIN) * t;
}

export function mineralBarHeight(value: number, max: number): number {
  if (!(max > 0) || !(value > 0)) return 0;
  const height = (value / max) * MINERAL_BAR_MAX_HEIGHT;
  return Math.min(MINERAL_BAR_MAX_HEIGHT, Math.max(MINERAL_BAR_MIN_HEIGHT, height));
}

export function mineralBars(
  amounts: { ironium: number; boranium: number; germanium: number },
  max: number,
): MineralBar[] {
  return [
    { color: IRONIUM_COLOR, height: mineralBarHeight(amounts.ironium, max) },
    { color: BORANIUM_COLOR, height: mineralBarHeight(amounts.boranium, max) },
    { color: GERMANIUM_COLOR, height: mineralBarHeight(amounts.germanium, max) },
  ];
}

export function populationColor(display: PlanetDisplay): string {
  if (display.owned) return display.ownerColor ?? OWNED_FALLBACK_COLOR;
  if (display.population === 0 || display.relation === null) return UNINHABITED_COLOR;
  if (display.relation === "friend") return FRIEND_COLOR;
  if (display.relation === "enemy") return ENEMY_COLOR;
  return NEUTRAL_COLOR;
}

export function mapLegend(mode: MapViewMode): string[] {
  if (mode === "normal") return ["Your planets", "Scanned", "Contact"];
  if (mode === "surface") return ["Ironium", "Boranium", "Germanium", "Bar height is surface kT"];
  if (mode === "concentration") return ["Ironium", "Boranium", "Germanium", "Bar height is concentration"];
  if (mode === "value") return ["Habitable", "Hostile", "Larger circle means a stronger reading"];
  if (mode === "population") return ["Yours", "Friend", "Neutral", "Enemy", "Uninhabited"];
  return ["Known planets"];
}
