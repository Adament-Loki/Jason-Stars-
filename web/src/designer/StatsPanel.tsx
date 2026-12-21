import type { DesignSpec, EngineAdvice } from "@jason-stars/contracts";

export function StatsPanel(props: { spec: DesignSpec | null; ghost: DesignSpec | null; advice: EngineAdvice | null }) {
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
        {!spec.isStarbase && spec.fuelCapacity > 0 ? <Row label="Fuel" value={`${spec.fuelCapacity}`} /> : null}
      </section>
      {!spec.isStarbase && props.advice ? (
        <section aria-label="Engines">
          <h3>Engines</h3>
          <Row label="Battle speed" value={`${props.advice.currentMq} mq`} />
          <Row label="Travel only" value={`${props.advice.travelOnlyMq} mq`} />
          <Row label="Target" value={`${props.advice.targetMq} mq`} />
          <Row label="For target" value={props.advice.nMin === null ? "—" : String(props.advice.nMin)} />
          <Row label="Usable floor" value={props.advice.nUsable === null ? "—" : `${props.advice.nUsable} for ${props.advice.usableFloorMq} mq`} />
        </section>
      ) : null}
      <section>
        <h3>Movement</h3>
        <Row label="Init / Move" value={`${spec.initiative} / ${spec.movement}`} />
        {spec.isStarbase ? <Row label="Warp" value="Immobile" /> : <Row label="Warp" value={spec.maxWarp === null ? "—" : String(spec.maxWarp)} />}
        {!spec.isStarbase && spec.rangeEmpty !== null ? <Row label="Range" value={`${spec.rangeEmpty} ly`} /> : null}
      </section>
      {spec.isStarbase ? (
        <section>
          <h3>Starbase</h3>
          <Row label="Dock" value={dockLabel(spec.utility.dockCapacity)} />
          <Row label="Repair" value={`${Math.round(spec.utility.repairBonus * 1000) / 10}%`} />
          <Row label="Beam range" value={`+${spec.utility.rangeBonus}`} />
          <Row label="Population" value={spec.utility.maxPopulation.toLocaleString("en-US")} />
          <Row label="Stargate" value={gateLabel(spec.utility.stargateSafeMass, spec.utility.stargateSafeRange)} />
          <Row label="Mass driver" value={spec.utility.massDriverSpeed === null ? "—" : `Warp ${spec.utility.massDriverSpeed}`} />
        </section>
      ) : null}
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

function dockLabel(capacity: number | null): string {
  if (capacity === null || capacity === 0) return "None";
  if (capacity < 0) return "Unlimited";
  return `${capacity} kT`;
}

function gateLabel(mass: number | null, range: number | null): string {
  if (mass === null && range === null) return "—";
  const massText = mass === null ? "—" : mass < 0 ? "Any mass" : `${mass} kT`;
  const rangeText = range === null ? "—" : range < 0 ? "Any range" : `${range} ly`;
  return `${massText}, ${rangeText}`;
}

function textDelta(current: number, next: number | undefined, suffix: string): string {
  if (next === undefined || next === current) return "";
  const delta = Math.round((next - current) * 1000) / 1000;
  const sign = delta > 0 ? "+" : "";
  return ` ${sign}${delta}${suffix}`;
}
