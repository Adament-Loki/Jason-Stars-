import type { PlayerView } from "@jason-stars/contracts";
import { habitabilityLabel, planetInfo, type PlanetInfo, type PlanetStatus } from "./planet-info";

const STATUS_LABEL: Record<PlanetStatus, string> = {
  owned: "Owned",
  scanned: "Scanned",
  contact: "Not scanned yet",
  unexplored: "Unexplored",
};

export function PlanetSummaryCard({ view, planetId }: { view: PlayerView; planetId: string }) {
  const info = planetInfo(view, planetId);
  if (!info) return null;
  const hidden = info.status === "contact" || info.status === "unexplored";
  const habText = habitabilityLabel(info.hab, info.immune);
  const habClass = info.immune || (info.hab !== null && info.hab >= 0) ? "planet-hab-good" : "planet-hab-bad";

  return (
    <section className="planet-summary-card" aria-label="Planet summary">
      <header className="planet-summary-head">
        <h2>{info.name}</h2>
        <span className={`planet-chip planet-chip-${info.status}`}>{STATUS_LABEL[info.status]}</span>
        {hidden ? null : (
          <span className="planet-chip planet-chip-owner" style={info.owner.color ? { color: info.owner.color, borderColor: info.owner.color } : undefined}>
            {info.owner.name}
          </span>
        )}
      </header>
      {info.status === "scanned" && info.reportYear !== null ? (
        <p className="planet-summary-age">{scanAgeLabel(info.reportYear, info.ageYears)}</p>
      ) : null}
      {hidden ? (
        <>
          <p>Not scanned yet</p>
          <p>({formatCoord(info.x)}, {formatCoord(info.y)})</p>
        </>
      ) : (
        <>
          <p className={`planet-hab ${info.hab === null && !info.immune ? "" : habClass}`}>{habText}</p>
          <dl className="planet-stats">
            <div><dt>Habitability</dt><dd>{info.hab === null ? "—" : `${info.hab}%`}</dd></div>
            {info.env ? (
              <>
                <div><dt>Gravity</dt><dd>{info.env.grav}</dd></div>
                <div><dt>Temperature</dt><dd>{info.env.temp}</dd></div>
                <div><dt>Radiation</dt><dd>{info.env.rad}</dd></div>
              </>
            ) : null}
            {info.surface && info.conc ? (
              <>
                <div><dt>Ironium</dt><dd>{info.surface.ironium} kT · {info.conc.ironium}%</dd></div>
                <div><dt>Boranium</dt><dd>{info.surface.boranium} kT · {info.conc.boranium}%</dd></div>
                <div><dt>Germanium</dt><dd>{info.surface.germanium} kT · {info.conc.germanium}%</dd></div>
              </>
            ) : (
              <div><dt>Minerals</dt><dd>Unknown</dd></div>
            )}
            <div>
              <dt>Population</dt>
              <dd>{populationLabel(info)}</dd>
            </div>
            {info.status === "owned" ? (
              <>
                <div><dt>Resources</dt><dd>{info.resources ?? "—"}</dd></div>
                <div><dt>Mines</dt><dd>{info.mines}</dd></div>
                <div><dt>Factories</dt><dd>{info.factories}</dd></div>
                <div><dt>Defenses</dt><dd>{info.defenses}</dd></div>
              </>
            ) : info.defenses !== null ? (
              <div><dt>Defenses</dt><dd>{info.defenses}%</dd></div>
            ) : null}
            <div><dt>Starbase</dt><dd>{info.starbase ?? "None"}</dd></div>
          </dl>
        </>
      )}
    </section>
  );
}

function scanAgeLabel(reportYear: number, ageYears: number): string {
  if (ageYears === 0) return `Scanned in ${reportYear} · this year`;
  if (ageYears === 1) return `Scanned in ${reportYear} · 1 year ago`;
  return `Scanned in ${reportYear} · ${ageYears} years ago`;
}

function populationLabel(info: PlanetInfo): string {
  if (info.population === null) return "Unknown";
  const pop = info.population.toLocaleString();
  if (info.maxPop !== null) return `${pop} / ${info.maxPop.toLocaleString()}`;
  return pop;
}

function formatCoord(value: number): string {
  return value.toFixed(1);
}
