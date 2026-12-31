import { useState } from "react";
import type { Minerals } from "@jason-stars/contracts";
import {
  BORANIUM_COLOR,
  DEFAULT_MINERAL_SCALE_KT,
  GERMANIUM_COLOR,
  IRONIUM_COLOR,
  concentrationPercent,
  formatMineralReadout,
  formatScaleKt,
  mineralBarPercent,
  nextMineralScale,
} from "./hab-mineral-layout";

const MINERALS = [
  { label: "Ironium", key: "ironium", color: IRONIUM_COLOR },
  { label: "Boranium", key: "boranium", color: BORANIUM_COLOR },
  { label: "Germanium", key: "germanium", color: GERMANIUM_COLOR },
] as const;

export function MineralBars({ surface, conc }: { surface: Minerals | null; conc: Minerals | null }) {
  const [scaleKt, setScaleKt] = useState(DEFAULT_MINERAL_SCALE_KT);
  if (!surface || !conc) {
    return <p className="mineral-unknown">Unknown</p>;
  }
  return (
    <div className="mineral-bars" aria-label="Mineral bars">
      <button
        type="button"
        className="mineral-scale"
        onClick={() => setScaleKt((current) => nextMineralScale(current))}
      >
        Scale {formatScaleKt(scaleKt)}
      </button>
      {MINERALS.map((mineral) => {
        const amount = surface[mineral.key];
        const concentration = conc[mineral.key];
        const readout = formatMineralReadout(amount, concentration);
        const tip = `${mineral.label} ${readout}`;
        return (
          <div key={mineral.key} className="meter-row mineral-bar-row" tabIndex={0} aria-label={tip}>
            <span className="meter-label">
              <span className="mineral-swatch" style={{ background: mineral.color }} />
              {mineral.label}
            </span>
            <div className="meter-track">
              <span
                className="mineral-fill"
                style={{ width: `${mineralBarPercent(amount, scaleKt)}%`, background: mineral.color }}
              />
              <span
                className="mineral-diamond"
                style={{ left: `${concentrationPercent(concentration)}%`, borderColor: mineral.color }}
              />
            </div>
            <span className="mineral-bar-value">{readout}</span>
            <span className="meter-tip" role="tooltip">{tip}</span>
          </div>
        );
      })}
    </div>
  );
}
