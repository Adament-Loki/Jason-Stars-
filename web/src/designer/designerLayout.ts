export type DesignerLayout = {
  left: number;
  stats: number;
  leftCollapsed: boolean;
  statsCollapsed: boolean;
  designsHidden: boolean;
};

export const LAYOUT_KEY = "designer.layout";
export const LEFT_MIN = 240;
export const LEFT_MAX = 440;
export const STATS_MIN = 200;
export const STATS_MAX = 320;

export const DEFAULT_LAYOUT: DesignerLayout = {
  left: 300,
  stats: 240,
  leftCollapsed: false,
  statsCollapsed: false,
  designsHidden: false,
};

export function clampLeft(value: number): number {
  return Math.min(LEFT_MAX, Math.max(LEFT_MIN, Math.round(value)));
}

export function clampStats(value: number): number {
  return Math.min(STATS_MAX, Math.max(STATS_MIN, Math.round(value)));
}

export function readLayout(): DesignerLayout {
  window.localStorage.removeItem("designer.theme");
  const raw = window.localStorage.getItem(LAYOUT_KEY);
  if (!raw) {
    return {
      ...DEFAULT_LAYOUT,
      designsHidden: window.localStorage.getItem("designer.designsCollapsed") === "1",
    };
  }
  try {
    const saved = JSON.parse(raw) as Partial<DesignerLayout>;
    return {
      left: clampLeft(typeof saved.left === "number" ? saved.left : DEFAULT_LAYOUT.left),
      stats: clampStats(typeof saved.stats === "number" ? saved.stats : DEFAULT_LAYOUT.stats),
      leftCollapsed: saved.leftCollapsed === true,
      statsCollapsed: saved.statsCollapsed === true,
      designsHidden: saved.designsHidden === true,
    };
  } catch {
    window.localStorage.removeItem(LAYOUT_KEY);
    return { ...DEFAULT_LAYOUT };
  }
}

export function writeLayout(layout: DesignerLayout): void {
  window.localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
}
