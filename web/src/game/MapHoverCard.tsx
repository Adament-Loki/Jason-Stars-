import type { RefObject } from "react";
import { habitabilityLabel } from "./planet-info";
import {
  BORANIUM_COLOR,
  GERMANIUM_COLOR,
  IRONIUM_COLOR,
} from "./hab-mineral-layout";
import {
  HOVER_CARD_WIDTH,
  miniMineralPercent,
  scanAgeText,
  type MapHover,
} from "./map-hover";

const STATUS_LABEL = {
  owned: "Owned",
  scanned: "Scanned",
  contact: "Not scanned yet",
  unexplored: "Unexplored",
} as const;

const MINERALS = [
  { key: "ironium", label: "Ironium", color: IRONIUM_COLOR },
  { key: "boranium", label: "Boranium", color: BORANIUM_COLOR },
  { key: "germanium", label: "Germanium", color: GERMANIUM_COLOR },
] as const;

export function MapHoverCard({
  hover,
  left,
  top,
  cardRef,
}: {
  hover: MapHover;
  left: number;
  top: number;
  cardRef: RefObject<HTMLDivElement | null>;
}) {
  return (
    <div
      ref={cardRef}
      className="map-hover-card"
      role="tooltip"
      aria-label="Map hover"
      style={{ left, top, width: HOVER_CARD_WIDTH }}
    >
      {hover.kind === "fleet" ? <FleetHoverBody hover={hover} /> : <PlanetHoverBody hover={hover} />}
    </div>
  );
}

function PlanetHoverBody({ hover }: { hover: Extract<MapHover, { kind: "planet" }> }) {
  const hidden = hover.status === "contact" || hover.status === "unexplored";
  const habClass = hover.immune || (hover.hab !== null && hover.hab >= 0) ? "planet-hab-good" : "planet-hab-bad";
  const age = scanAgeText(hover.status, hover.reportYear, hover.ageYears);
  return (
    <>
      <header className="map-hover-head">
        <strong>{hover.name}</strong>
        <span className={`planet-chip planet-chip-${hover.status}`}>{STATUS_LABEL[hover.status]}</span>
      </header>
      {hidden ? (
        <p>Not scanned yet</p>
      ) : (
        <>
          {hover.ownerName ? (
            <p className="map-hover-owner" style={hover.ownerColor ? { color: hover.ownerColor } : undefined}>{hover.ownerName}</p>
          ) : null}
          <p className={`map-hover-hab ${hover.hab === null && !hover.immune ? "" : habClass}`}>
            {habitabilityLabel(hover.hab, hover.immune)}
          </p>
          <MiniMinerals surface={hover.surface} />
          <p>Population {hover.population === null ? "Unknown" : hover.population.toLocaleString()}</p>
          {age ? <p className="map-hover-age">{age}</p> : null}
        </>
      )}
    </>
  );
}

function FleetHoverBody({ hover }: { hover: Extract<MapHover, { kind: "fleet" }> }) {
  return (
    <>
      <header className="map-hover-head">
        <strong>{hover.name}</strong>
      </header>
      <p className="map-hover-owner" style={hover.ownerColor ? { color: hover.ownerColor } : undefined}>{hover.ownerName}</p>
      {hover.shipCount === null ? null : <p>{hover.shipCount === 1 ? "1 ship" : `${hover.shipCount} ships`}</p>}
    </>
  );
}

function MiniMinerals({ surface }: { surface: { ironium: number; boranium: number; germanium: number } | null }) {
  if (!surface) return <p>Minerals unknown</p>;
  return (
    <div className="map-hover-minerals" aria-label="Mineral bars">
      {MINERALS.map((mineral) => (
        <div key={mineral.key} className="map-hover-mineral">
          <span>{mineral.label}</span>
          <span className="map-hover-track">
            <span
              className="map-hover-fill"
              style={{ width: `${miniMineralPercent(surface[mineral.key])}%`, background: mineral.color }}
            />
          </span>
        </div>
      ))}
    </div>
  );
}
