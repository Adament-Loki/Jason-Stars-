import type { DesignSpec } from "@jason-stars/contracts";

export function StatsPanel(props: { spec: DesignSpec | null; ghost: DesignSpec | null }) {
  const spec = props.spec;
  if (!spec) return <aside className="stats" tabIndex={0}><h2>Stats</h2><p className="muted">Choose a design.</p></aside>;
  const ghost = props.ghost;
  return (
    <aside className="stats" tabIndex={0}>
      <h2>Stats</h2>
      <section>
        <h3>Cost of one</h3>
        <p>
          <span className="ir">Ir {spec.cost.ironium}<Delta current={spec.cost.ironium} next={ghost?.cost.ironium} /></span>
          <span className="bo">Bo {spec.cost.boranium}<Delta current={spec.cost.boranium} next={ghost?.cost.boranium} /></span>
        </p>
        <p>
          <span className="ge">Ge {spec.cost.germanium}<Delta current={spec.cost.germanium} next={ghost?.cost.germanium} /></span>
          <span>Re {spec.cost.resources}<Delta current={spec.cost.resources} next={ghost?.cost.resources} /></span>
        </p>
      </section>
      <section>
        <h3>Hull</h3>
        <Row label="Mass" value={`${spec.mass} kT`} delta={textDelta(spec.mass, ghost?.mass, " kT")} />
        <Row label="Armor" value={`${spec.armor} dp`} delta={textDelta(spec.armor, ghost?.armor, " dp")} />
        {spec.shield > 0 || (ghost && ghost.shield > 0) ? <Row label="Shield" value={`${spec.shield} dp`} delta={textDelta(spec.shield, ghost?.shield, " dp")} /> : null}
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
        <Row label="Cloak" value={`${spec.cloakPercent}%`} delta={textDelta(spec.cloakPercent, ghost?.cloakPercent, "%")} />
        <Row label="Jammer" value={`${Math.round(spec.jammer * 1000) / 10}%`} />
        <Row label="Rating" value={String(spec.rating)} delta={textDelta(spec.rating, ghost?.rating, "")} />
        <Row label="Scan" value={`${spec.scanRange || "—"} / ${spec.penScanRange || "—"}`} />
      </section>
    </aside>
  );
}

function Row(props: { label: string; value: string; delta?: string }) {
  return (
    <p className="stat-row">
      <span>{props.label}</span>
      <span>{props.value}{props.delta ? <span className="ghost-delta">{props.delta}</span> : null}</span>
    </p>
  );
}

function Delta(props: { current: number; next: number | undefined }) {
  const text = textDelta(props.current, props.next, "");
  if (!text) return null;
  return <span className="ghost-delta">{text}</span>;
}

function textDelta(current: number, next: number | undefined, suffix: string): string {
  if (next === undefined || next === current) return "";
  const delta = Math.round((next - current) * 1000) / 1000;
  const sign = delta > 0 ? "+" : "";
  return ` ${sign}${delta}${suffix}`;
}
