import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type Ref } from "react";
import { PartIcon } from "../research/icon";
import type { PartCard } from "./api";
import { filterParts, partCategories, type PartSort } from "./partFilter";
import { slotMarker } from "./slotStyle";

const STORAGE = "designer.components";

export function PartList(props: {
  parts: PartCard[];
  query: string;
  showLocked: boolean;
  armed: string | null;
  fitsSlot: boolean;
  onQuery: (value: string) => void;
  onShowLocked: (value: boolean) => void;
  onFitsSlot: (value: boolean) => void;
  onPick: (part: PartCard) => void;
  onFill: (part: PartCard) => void;
  onDetails: (part: PartCard) => void;
  onPointerDown: (part: PartCard, event: ReactPointerEvent<HTMLButtonElement>) => void;
  searchRef?: Ref<HTMLInputElement>;
}) {
  const list = useRef<HTMLUListElement>(null);
  const [category, setCategory] = useState<string | null>(null);
  const [sort, setSort] = useState<PartSort>("name");
  const [detail, setDetail] = useState<PartCard | null>(null);
  const shown = filterParts(props.parts, { query: props.query, category, sort });
  const categories = partCategories(props.parts);

  useEffect(() => {
    const raw = window.localStorage.getItem(STORAGE);
    if (!raw) return;
    try {
      const saved = JSON.parse(raw) as { category?: string | null; sort?: PartSort; showLocked?: boolean };
      if (saved.category) setCategory(saved.category);
      if (saved.sort) setSort(saved.sort);
      if (typeof saved.showLocked === "boolean") props.onShowLocked(saved.showLocked);
    } catch {
      window.localStorage.removeItem(STORAGE);
    }
  }, []);

  useEffect(() => {
    window.localStorage.setItem(STORAGE, JSON.stringify({ category, sort, showLocked: props.showLocked }));
  }, [category, sort, props.showLocked]);

  function move(event: KeyboardEvent<HTMLUListElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const buttons = [...(list.current?.querySelectorAll("button.part-row") ?? [])] as HTMLButtonElement[];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0) return;
    event.preventDefault();
    buttons[index + (event.key === "ArrowDown" ? 1 : -1)]?.focus();
  }

  return (
    <section className="part-list" aria-label="Components">
      <header><h2>Components</h2></header>
      <input
        ref={props.searchRef}
        aria-label="Search parts"
        placeholder="Search parts…"
        value={props.query}
        onChange={(event) => props.onQuery(event.target.value)}
      />
      <div className="chips" role="toolbar" aria-label="Part filters">
        <button type="button" aria-pressed={category === null} onClick={() => setCategory(null)}>All</button>
        {categories.map((item) => (
          <button key={item} type="button" aria-pressed={category === item} onClick={() => setCategory(item)}>{item}</button>
        ))}
      </div>
      <div className="filter-row">
        <label>
          Sort
          <select aria-label="Sort parts" value={sort} onChange={(event) => setSort(event.target.value as PartSort)}>
            <option value="name">Name</option>
            <option value="mass">Mass</option>
            <option value="tech">Tech</option>
            <option value="cost">Cost</option>
          </select>
        </label>
        <label className="lock-toggle">
          <input type="checkbox" checked={props.fitsSlot} onChange={(event) => props.onFitsSlot(event.target.checked)} />
          Fits selected slot
        </label>
        <label className="lock-toggle">
          <input type="checkbox" checked={props.showLocked} onChange={(event) => props.onShowLocked(event.target.checked)} />
          Show locked
        </label>
      </div>
      <ul ref={list} onKeyDown={move}>
        {shown.map((part) => (
          <li key={part.id}>
            <button
              type="button"
              className={props.armed === part.id ? "part-row armed-part" : "part-row"}
              disabled={!part.available}
              onClick={(event) => {
                if (event.detail > 1) return;
                props.onPick(part);
              }}
              onDoubleClick={() => props.onFill(part)}
              onFocus={() => setDetail(part)}
              onPointerEnter={() => setDetail(part)}
              onPointerDown={(event) => props.onPointerDown(part, event)}
            >
              <PartIcon image={part.image} size="tile" category={part.category} />
              <span className="marker-chip">{slotMarker(part.slotType ?? part.category)}</span>
              <span className="part-copy">
                <span>{part.headline}</span>
                <span className="meta">{part.mass} kT{part.tags.includes("Mystery Trader") ? " · Mystery Trader" : ""}</span>
              </span>
              <span className="minerals">
                <span className="ir">Ir {part.discounted.ironium}</span>
                <span className="bo">Bo {part.discounted.boranium}</span>
                <span className="ge">Ge {part.discounted.germanium}</span>
                <span>Re {part.discounted.resources}</span>
              </span>
            </button>
            <button type="button" className="details-button" aria-label={`Details ${part.name}`} onClick={() => { setDetail(part); props.onDetails(part); }}>Details</button>
          </li>
        ))}
      </ul>
      {detail ? (
        <article className="detail-card" aria-label="Part details">
          <h3>{detail.name}</h3>
          <p>{detail.description}</p>
          <ul>
            {detail.statRows.map((row) => <li key={row.label}>{row.label}: {row.value}</li>)}
          </ul>
        </article>
      ) : null}
    </section>
  );
}
