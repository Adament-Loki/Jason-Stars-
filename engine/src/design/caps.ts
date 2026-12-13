import type { DesignConfig } from "./config.js";

export function designCap(config: DesignConfig, kind: "ship" | "starbase", construction: number): number {
  const caps = config.designCaps;
  const base = kind === "ship" ? caps.base.ship : caps.base.starbase;
  const level = Math.max(0, Math.floor(construction));
  let extra = 0;
  let last = 0;
  for (const row of caps.construction) {
    if (level >= row.level) {
      extra += kind === "ship" ? row.ship : row.starbase;
      last = Math.max(last, row.level);
    }
  }
  if (caps.continueEvery > 0 && level > last) {
    const capped = Math.min(level, caps.continueThrough);
    const steps = Math.floor((capped - last) / caps.continueEvery);
    extra += steps * (kind === "ship" ? caps.continueShip : caps.continueStarbase);
  }
  return base + extra;
}
