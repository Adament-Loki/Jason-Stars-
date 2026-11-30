import {
  ATTRIBUTE_MAX,
  ATTRIBUTE_MIN,
  SURFACE_MAX_KT,
  type MineralDeposit,
  type Planet,
} from "@jason-stars/contracts";

const ATTRIBUTES = [
  { label: "Gravity", key: "baseGravity", color: "#4c6fff" },
  { label: "Temperature", key: "baseTemperature", color: "#d03030" },
  { label: "Radiation", key: "baseRadiation", color: "#2f9e3a" },
] as const;

const MINERALS = [
  { label: "Iron", key: "iron", color: "#4c6fff" },
  { label: "Boron", key: "boron", color: "#2f9e3a" },
  { label: "Germanium", key: "germanium", color: "#e6d34a" },
] as const;

export function PlanetSummary({
  planet,
  onClose,
}: {
  planet: Planet | null;
  onClose: () => void;
}) {
  if (!planet) {
    return (
      <aside className="planet-summary" aria-label="Planet summary">
        <h2>Planet</h2>
        <p className="planet-empty">Click a planet. Its environment and minerals show up here.</p>
      </aside>
    );
  }

  return (
    <aside className="planet-summary" aria-label={`${planet.name} summary`}>
      <header className="planet-heading">
        <h2>{planet.name}</h2>
        <button type="button" className="secondary" onClick={onClose}>
          Close
        </button>
      </header>
      <p className="planet-meta">
        {planet.id} · {formatLy(planet.x)} ly, {formatLy(planet.y)} ly
      </p>

      <section className="planet-block" aria-label="Base environment">
        <h3>Environment</h3>
        <p className="planet-scale">Base value, {ATTRIBUTE_MIN} to +{ATTRIBUTE_MAX}</p>
        {ATTRIBUTES.map((attribute) => (
          <AttributeRow
            key={attribute.key}
            label={attribute.label}
            value={planet[attribute.key]}
            color={attribute.color}
          />
        ))}
      </section>

      <section className="planet-block" aria-label="Minerals">
        <h3>Minerals</h3>
        <p className="planet-scale">Surface, 0 to {SURFACE_MAX_KT.toLocaleString("en-US")} kt</p>
        {MINERALS.map((mineral) => (
          <MineralRow
            key={mineral.key}
            label={mineral.label}
            deposit={planet[mineral.key]}
            color={mineral.color}
          />
        ))}
      </section>
    </aside>
  );
}

function AttributeRow({ label, value, color }: { label: string; value: number; color: string }) {
  const percent = ((value - ATTRIBUTE_MIN) / (ATTRIBUTE_MAX - ATTRIBUTE_MIN)) * 100;
  return (
    <div className="meter-row">
      <span className="meter-label">{label}</span>
      <div className="meter-track" aria-hidden="true">
        <span className="meter-zero" />
        <span className="meter-diamond" style={{ left: `${percent}%`, borderColor: color }} />
      </div>
      <span className="meter-readout">{formatSigned(value)}</span>
    </div>
  );
}

function MineralRow({
  label,
  deposit,
  color,
}: {
  label: string;
  deposit: MineralDeposit;
  color: string;
}) {
  const percent = (deposit.surfaceKt / SURFACE_MAX_KT) * 100;
  return (
    <div className="mineral-row">
      <span className="meter-label">
        <span className="mineral-swatch" style={{ background: color }} />
        {label}
      </span>
      <div className="meter-track" aria-hidden="true">
        <span className="mineral-fill" style={{ width: `${percent}%`, background: color }} />
      </div>
      <span className="meter-readout">
        {deposit.concentration}%
        <span className="mineral-kt">{formatKt(deposit.surfaceKt)}</span>
      </span>
    </div>
  );
}

function formatSigned(value: number): string {
  if (value > 0) return `+${value}`;
  return String(value);
}

function formatLy(value: number): string {
  return value.toLocaleString("en-US", { maximumFractionDigits: 1 });
}

function formatKt(value: number): string {
  return `${value.toLocaleString("en-US", { maximumFractionDigits: 1 })} kt`;
}
