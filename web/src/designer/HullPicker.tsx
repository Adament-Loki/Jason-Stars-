import { useMemo, useState, type KeyboardEvent } from "react";
import { PartIcon } from "../research/icon";
import type { HullCard } from "./api";

export function HullPicker(props: { hulls: HullCard[]; kind: "ship" | "starbase"; onPick: (hull: HullCard) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [size, setSize] = useState("all");
  const sizes = useMemo(() => [...new Set(props.hulls.filter((hull) => hull.kind === props.kind && hull.sizeClass).map((hull) => hull.sizeClass as string))], [props.hulls, props.kind]);
  const hulls = props.hulls.filter((hull) => {
    if (hull.kind !== props.kind) return false;
    if (size !== "all" && hull.sizeClass !== size) return false;
    const text = query.trim().toLowerCase();
    return !text || hull.name.toLowerCase().includes(text) || hull.id.includes(text);
  });

  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>(".hull-card")];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0) return;
    event.preventDefault();
    buttons[index + (event.key === "ArrowDown" ? 1 : -1)]?.focus();
  }

  return (
    <div className="picker" role="dialog" aria-label="Available hull types" onKeyDown={onKey}>
      <header>
        <h2>Available hull types</h2>
        <button type="button" onClick={props.onClose}>Close</button>
      </header>
      <div className="filter-row">
        <input aria-label="Search hulls" placeholder="Search hulls…" value={query} onChange={(event) => setQuery(event.target.value)} />
        <label>
          Size
          <select aria-label="Hull size" value={size} onChange={(event) => setSize(event.target.value)}>
            <option value="all">All sizes</option>
            {sizes.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
      </div>
      <div className="picker-grid">
        {hulls.map((hull) => (
          <button key={hull.id} type="button" className="hull-card" disabled={!hull.available} onClick={() => props.onPick(hull)}>
            <PartIcon image={hull.image} size="hull" category={hull.category} />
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
