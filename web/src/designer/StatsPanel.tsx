import type { DesignSpec } from "@jason-stars/contracts";

export function StatsPanel(props: { spec: DesignSpec | null }) {
  const spec = props.spec;
  if (!spec) return <aside className="stats"><h2>Stats</h2><p className="muted">Choose a design.</p></aside>;
  return (
    <aside className="stats">
      <h2>Stats</h2>
      <section>
        <h3>Cost of one</h3>
        <p><span className="ir">Ir {spec.cost.ironium}</span> <span className="bo">Bo {spec.cost.boranium}</span></p>
        <p><span className="ge">Ge {spec.cost.germanium}</span> Re {spec.cost.resources}</p>
      </section>
      <section>
        <h3>Hull</h3>
        <Row label="Mass" value={`${spec.mass} kT`} />
        <Row label="Armor" value={`${spec.armor} dp`} />
        {spec.shield > 0 ? <Row label="Shield" value={`${spec.shield} dp`} /> : null}
        {spec.cargo > 0 ? <Row label="Cargo" value={`${spec.cargo} kT`} /> : null}
        {spec.fuelCapacity > 0 ? <Row label="Fuel" value={`${spec.fuelCapacity}`} /> : null}
      </section>
      <section>
        <h3>Movement</h3>
        <Row label="Init / Move" value={`${spec.initiative} / ${spec.movement}`} />
        {spec.isStarbase ? <Row label="Warp" value="Immobile" /> : <Row label="Warp" value={spec.maxWarp === null ? "—" : String(spec.maxWarp)} />}
        {spec.rangeEmpty !== null ? <Row label="Range" value={`${spec.rangeEmpty} ly`} /> : null}
      </section>
      <section>
        <h3>Combat</h3>
        <Row label="Cloak" value={`${spec.cloakPercent}%`} />
        <Row label="Jammer" value={`${Math.round(spec.jammer * 1000) / 10}%`} />
        <Row label="Rating" value={String(spec.rating)} />
        <Row label="Scan" value={`${spec.scanRange || "—"} / ${spec.penScanRange || "—"}`} />
      </section>
    </aside>
  );
}

function Row(props: { label: string; value: string }) {
  return (
    <p className="stat-row">
      <span>{props.label}</span>
      <span>{props.value}</span>
    </p>
  );
}
