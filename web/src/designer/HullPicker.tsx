import type { HullCard } from "./api";

export function HullPicker(props: { hulls: HullCard[]; kind: "ship" | "starbase"; onPick: (hull: HullCard) => void; onClose: () => void }) {
  const hulls = props.hulls.filter((hull) => hull.kind === props.kind);
  return (
    <div className="picker" role="dialog" aria-label="Available hull types">
      <header>
        <h2>Available hull types</h2>
        <button type="button" onClick={props.onClose}>Close</button>
      </header>
      <div className="picker-grid">
        {hulls.map((hull) => (
          <button key={hull.id} type="button" className="hull-card" disabled={!hull.available} onClick={() => props.onPick(hull)}>
            <strong>{hull.name}</strong>
            <span>{hull.sizeClass ?? hull.kind} · {hull.slots.length} slots</span>
            <span>Re {hull.cost.resources}</span>
            {hull.available ? null : <span className="need">{hull.reason}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
