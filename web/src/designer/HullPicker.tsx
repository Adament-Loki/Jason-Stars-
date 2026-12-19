import { useMemo, useState, type KeyboardEvent } from "react";
import { PartIcon } from "../research/icon";
import type { HullCard } from "./api";
import { Dialog } from "./Dialog";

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
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>(".hull-card:not(:disabled)")];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0) {
      if (event.key === "ArrowDown" || event.key === "ArrowRight") {
        event.preventDefault();
        buttons[0]?.focus();
      }
      return;
    }
    event.preventDefault();
    const step = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : -1;
    buttons[index + step]?.focus();
  }

  return (
    <Dialog label="Available hull types" onClose={props.onClose} className="picker" initialFocus="[aria-label='Search hulls']">
      <div onKeyDown={onKey}>
        <header className="dialog-header">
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
              <PartIcon image={hull.image} size="md" category={hull.category} />
              <strong>{hull.name}</strong>
              <span>{hull.sizeClass ?? hull.kind} · {hull.slots.length} slots</span>
              <span>Re {hull.cost.resources}</span>
              {hull.available ? null : <span className="need">{hull.reason}</span>}
            </button>
          ))}
        </div>
      </div>
    </Dialog>
  );
}
