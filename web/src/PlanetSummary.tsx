import {
  ATTRIBUTE_MAX,
  ATTRIBUTE_MIN,
  CONCENTRATION_MAX,
  CONCENTRATION_MIN,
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

export function PlanetSummary({ planet }: { planet: Planet }) {
  return (
    <aside className="planet-summary" aria-label={`${planet.name} summary`}>
      <div>
        <h2>
          {planet.name}
          {planet.homeworld ? <span className="homeworld-tag">Homeworld</span> : null}
        </h2>
        <p className="planet-coords">
          {planet.x.toLocaleString("en-US", { maximumFractionDigits: 1 })} × {planet.y.toLocaleString("en-US", { maximumFractionDigits: 1 })} ly
        </p>
      </div>
      <div className="planet-groups">
        <div className="planet-group">
          {ATTRIBUTES.map((attribute) => (
            <AttributeRow
              key={attribute.key}
              label={attribute.label}
              value={planet[attribute.key]}
              color={attribute.color}
            />
          ))}
        </div>
        <div className="planet-group">
          {MINERALS.map((mineral) => (
            <MineralRow key={mineral.key} label={mineral.label} deposit={planet[mineral.key]} color={mineral.color} />
          ))}
        </div>
      </div>
    </aside>
  );
}

function AttributeRow({ label, value, color }: { label: string; value: number; color: string }) {
  const percent = ((value - ATTRIBUTE_MIN) / (ATTRIBUTE_MAX - ATTRIBUTE_MIN)) * 100;
  const readout = formatSigned(value);
  return (
    <div className="meter-row" tabIndex={0} aria-label={`${label} ${readout}`}>
      <span className="meter-label">{label}</span>
      <div className="meter-track">
        <span className="meter-zero" />
        <span className="meter-diamond" style={{ left: `${percent}%`, borderColor: color }} />
      </div>
      <span className="meter-tip" role="tooltip">
        {readout}
      </span>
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
  const surface = (deposit.surfaceKt / SURFACE_MAX_KT) * 100;
  const concentration =
    ((deposit.concentration - CONCENTRATION_MIN) / (CONCENTRATION_MAX - CONCENTRATION_MIN)) * 100;
  const readout = `${formatKt(deposit.surfaceKt)} · ${deposit.concentration}%`;
  return (
    <div className="meter-row" tabIndex={0} aria-label={`${label} ${readout}`}>
      <span className="meter-label">
        <span className="mineral-swatch" style={{ background: color }} />
        {label}
      </span>
      <div className="meter-track">
        <span className="mineral-fill" style={{ width: `${surface}%`, background: color }} />
        {/* Low concentration is the left edge. Higher concentration moves right. */}
        <span className="mineral-mark" style={{ left: `${concentration}%`, background: color }} />
      </div>
      <span className="meter-tip" role="tooltip">
        {readout}
      </span>
    </div>
  );
}

function formatSigned(value: number): string {
  if (value > 0) return `+${value}`;
  return String(value);
}

function formatKt(value: number): string {
  return `${value.toLocaleString("en-US", { maximumFractionDigits: 1 })} kt`;
}
