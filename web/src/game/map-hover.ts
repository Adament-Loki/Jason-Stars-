import type { Minerals } from "@jason-stars/contracts";
import { SURFACE_MAX_KT } from "@jason-stars/contracts";
import { mineralBarPercent } from "./hab-mineral-layout";
import type { PlanetInfo, PlanetStatus } from "./planet-info";

/** Hover card appears after the pointer rests on a target this long. */
export const HOVER_DELAY_MS = 300;
export const HOVER_CARD_GAP = 16;
export const HOVER_CARD_EDGE = 8;
export const HOVER_CARD_WIDTH = 220;
export const HOVER_MINERAL_SCALE_KT = SURFACE_MAX_KT;

export type PlanetHover = {
  kind: "planet";
  id: string;
  name: string;
  status: PlanetStatus;
  ownerName: string | null;
  ownerColor: string | null;
  hab: number | null;
  immune: boolean;
  surface: Minerals | null;
  conc: Minerals | null;
  population: number | null;
  reportYear: number | null;
  ageYears: number | null;
};

export type FleetHover = {
  kind: "fleet";
  id: string;
  name: string;
  ownerName: string;
  ownerColor: string | null;
  shipCount: number | null;
};

export type MapHover = PlanetHover | FleetHover;

export type HoverBox = {
  left: number;
  top: number;
  width: number;
  height: number;
};

/** Place the card beside the cursor and keep it inside the map. */
export function placeHoverCard(
  cursorX: number,
  cursorY: number,
  cardWidth: number,
  cardHeight: number,
  mapWidth: number,
  mapHeight: number,
): { left: number; top: number } {
  const maxLeft = Math.max(HOVER_CARD_EDGE, mapWidth - cardWidth - HOVER_CARD_EDGE);
  const maxTop = Math.max(HOVER_CARD_EDGE, mapHeight - cardHeight - HOVER_CARD_EDGE);
  let left = cursorX + HOVER_CARD_GAP;
  let top = cursorY + HOVER_CARD_GAP;
  if (left + cardWidth > mapWidth - HOVER_CARD_EDGE) left = cursorX - HOVER_CARD_GAP - cardWidth;
  if (top + cardHeight > mapHeight - HOVER_CARD_EDGE) top = cursorY - HOVER_CARD_GAP - cardHeight;
  left = Math.min(maxLeft, Math.max(HOVER_CARD_EDGE, left));
  top = Math.min(maxTop, Math.max(HOVER_CARD_EDGE, top));
  if (coversCursor(left, top, cardWidth, cardHeight, cursorX, cursorY)) {
    left = cursorX + HOVER_CARD_GAP;
    if (left + cardWidth > mapWidth - HOVER_CARD_EDGE) left = Math.max(HOVER_CARD_EDGE, cursorX - HOVER_CARD_GAP - cardWidth);
    top = Math.min(maxTop, Math.max(HOVER_CARD_EDGE, cursorY + HOVER_CARD_GAP));
  }
  return { left, top };
}

export function planetHoverFromInfo(info: PlanetInfo): PlanetHover | null {
  if (info.status === "unexplored") return null;
  if (info.status === "contact") {
    return {
      kind: "planet",
      id: info.id,
      name: info.name,
      status: "contact",
      ownerName: null,
      ownerColor: null,
      hab: null,
      immune: false,
      surface: null,
      conc: null,
      population: null,
      reportYear: null,
      ageYears: null,
    };
  }
  return {
    kind: "planet",
    id: info.id,
    name: info.name,
    status: info.status,
    ownerName: info.owner.name,
    ownerColor: info.owner.color,
    hab: info.hab,
    immune: info.immune,
    surface: info.surface,
    conc: info.conc,
    population: info.population,
    reportYear: info.reportYear,
    ageYears: info.ageYears,
  };
}

export function fleetShipCount(owned: boolean, tokens: { quantity: number }[] | null, designs: { count: number }[] | null): number | null {
  if (owned) {
    if (!tokens) return null;
    return tokens.reduce((sum, token) => sum + token.quantity, 0);
  }
  if (!designs || designs.length === 0) return null;
  return designs.reduce((sum, design) => sum + design.count, 0);
}

export function fleetHoverName(owned: boolean, name: string | null): string {
  if (owned && name) return name;
  return "Seen fleet";
}

export function miniMineralPercent(surfaceKt: number): number {
  return mineralBarPercent(surfaceKt, HOVER_MINERAL_SCALE_KT);
}

export function scanAgeText(status: PlanetStatus, reportYear: number | null, ageYears: number | null): string | null {
  if (status === "owned") return "Current";
  if (status !== "scanned" || reportYear === null || ageYears === null) return null;
  if (ageYears === 0) return `Scanned in ${reportYear} · this year`;
  if (ageYears === 1) return `Scanned in ${reportYear} · 1 year ago`;
  return `Scanned in ${reportYear} · ${ageYears} years ago`;
}

function coversCursor(left: number, top: number, width: number, height: number, cursorX: number, cursorY: number): boolean {
  return cursorX >= left && cursorX <= left + width && cursorY >= top && cursorY <= top + height;
}

export function hoverBoxContains(box: HoverBox, x: number, y: number): boolean {
  return coversCursor(box.left, box.top, box.width, box.height, x, y);
}
