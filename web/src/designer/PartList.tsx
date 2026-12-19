import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type Ref } from "react";
import { PartIcon } from "../research/icon";
import type { PartCard } from "./api";
import { filterParts, keyStatValue, partCategories, techLevel, type PartSort, type SortDirection } from "./partFilter";
import { slotMarker } from "./slotStyle";
import { placeTooltip } from "./tooltipPlace";

const STORAGE = "designer.components";
const HINT = "Drop or click: +1 (engine slots: fill). Shift: +4. Ctrl: fill.";

export function PartList(props: {
  parts: PartCard[];
  query: string;
  showLocked: boolean;
  armed: string | null;
  fitsSlot: boolean;
  selectedSlot: number | null;
  onQuery: (value: string) => void;
  onShowLocked: (value: boolean) => void;
  onFitsSlot: (value: boolean) => void;
  onPick: (part: PartCard, modifiers?: { shiftKey: boolean; ctrlKey: boolean }) => void;
  onFill: (part: PartCard) => void;
  onDetails: (part: PartCard) => void;
  onPointerDown: (part: PartCard, event: ReactPointerEvent<HTMLButtonElement>) => void;
  grabbing?: boolean;
  searchRef?: Ref<HTMLInputElement>;
}) {
  const list = useRef<HTMLUListElement>(null);
  const chips = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLElement>(null);
  const hoverTimer = useRef(0);
  const [category, setCategory] = useState<string | null>(null);
  const [sort, setSort] = useState<PartSort>("name");
  const [direction, setDirection] = useState<SortDirection>("asc");
  const [fitsOverride, setFitsOverride] = useState<boolean | null>(null);
  const [view, setView] = useState<"rows" | "grid">("rows");
  const [tipPart, setTipPart] = useState<PartCard | null>(null);
  const [tipAnchor, setTipAnchor] = useState<DOMRect | null>(null);
  const [tipPos, setTipPos] = useState({ left: 0, top: 0 });
  const [pinned, setPinned] = useState<PartCard | null>(null);
  const [pinOpen, setPinOpen] = useState(false);
  const [overflowOpen, setOverflowOpen] = useState(false);
  const [visibleChips, setVisibleChips] = useState(99);
  const [ready, setReady] = useState(false);
  const shown = filterParts(props.parts, { query: props.query, category, sort, direction });
  const categories = partCategories(props.parts);

  useEffect(() => {
    const raw = window.localStorage.getItem(STORAGE);
    if (!raw) {
      setReady(true);
      return;
    }
    try {
      const saved = JSON.parse(raw) as { category?: string | null; sort?: PartSort; direction?: SortDirection; fitsOverride?: boolean | null; showLocked?: boolean; view?: "rows" | "grid" };
      if (saved.category) setCategory(saved.category);
      if (saved.sort) setSort(saved.sort);
      if (saved.direction === "asc" || saved.direction === "desc") setDirection(saved.direction);
      if (saved.fitsOverride === true || saved.fitsOverride === false || saved.fitsOverride === null) setFitsOverride(saved.fitsOverride);
      if (saved.view === "grid" || saved.view === "rows") setView(saved.view);
      if (typeof saved.showLocked === "boolean") props.onShowLocked(saved.showLocked);
    } catch {
      window.localStorage.removeItem(STORAGE);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    window.localStorage.setItem(STORAGE, JSON.stringify({ category, sort, direction, fitsOverride, showLocked: props.showLocked, view }));
  }, [ready, category, sort, direction, fitsOverride, props.showLocked, view]);

  useEffect(() => {
    const next = fitsOverride ?? props.selectedSlot !== null;
    if (next !== props.fitsSlot) props.onFitsSlot(next);
  }, [fitsOverride, props.selectedSlot, props.fitsSlot, props.onFitsSlot]);

  useLayoutEffect(() => {
    const node = chips.current;
    if (!node) return;
    const buttons = [...node.querySelectorAll<HTMLButtonElement>("button[data-chip]")];
    const measure = () => {
      const chipsNow = [...node.querySelectorAll<HTMLButtonElement>("button[data-chip]")];
      if (chipsNow.length === 0 || node.clientWidth === 0) return;
      const restored = chipsNow.filter((button) => button.hidden);
      for (const button of restored) button.hidden = false;
      const fit = (reserve: number) => {
        const limit = node.clientWidth - reserve;
        let used = node.querySelector("button")?.offsetWidth ?? 0;
        let count = 0;
        for (const button of chipsNow) {
          const width = button.offsetWidth;
          button.dataset.width = String(width);
          used += width + 4;
          if (used > limit) break;
          count += 1;
        }
        return count;
      };
      let count = fit(0);
      if (count < chipsNow.length) count = fit(28);
      for (const button of restored) button.hidden = true;
      setVisibleChips((current) => (current === count ? current : count));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [categories.join("|"), props.parts.length]);

  useLayoutEffect(() => {
    if (!tipPart || !tipAnchor || !tip.current) return;
    const box = tip.current.getBoundingClientRect();
    setTipPos(placeTooltip(tipAnchor, { width: box.width, height: box.height }, { width: window.innerWidth, height: window.innerHeight }));
  }, [tipPart, tipAnchor]);

  function scheduleTip(part: PartCard, target: HTMLElement) {
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => {
      setTipAnchor(target.getBoundingClientRect());
      setTipPart(part);
    }, 400);
  }

  function hideTip() {
    window.clearTimeout(hoverTimer.current);
    setTipPart(null);
    setTipAnchor(null);
  }

  function pin(part: PartCard) {
    setPinned(part);
    setPinOpen(true);
    props.onDetails(part);
    hideTip();
  }

  function move(event: KeyboardEvent<HTMLUListElement>) {
    if (event.key === "i") {
      const button = (event.target as HTMLElement).closest("button.part-row");
      const id = button instanceof HTMLElement ? button.dataset.partId : null;
      const part = shown.find((item) => item.id === id);
      if (!part) return;
      event.preventDefault();
      event.stopPropagation();
      pin(part);
      return;
    }
    if (props.grabbing) return;
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const buttons = [...(list.current?.querySelectorAll("button.part-row") ?? [])] as HTMLButtonElement[];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0) return;
    event.preventDefault();
    const step = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : -1;
    buttons[index + step]?.focus();
  }

  const hiddenChips = categories.slice(visibleChips);

  return (
    <section className="part-list" aria-label="Components" data-drop-zone="palette">
      <header className="palette-head">
        {view === "rows" ? <h2>Components</h2> : null}
        {view === "grid" ? (
          <>
            <select aria-label="Sort parts" value={sort} onChange={(event) => setSort(event.target.value as PartSort)}>
              <option value="name">Name</option>
              <option value="mass">Mass</option>
              <option value="tech">Tech</option>
              <option value="cost">Cost</option>
              <option value="keyStat">Key stat</option>
            </select>
            <button type="button" aria-label="Sort direction" onClick={() => setDirection((current) => current === "asc" ? "desc" : "asc")}>{direction === "asc" ? "▴" : "▾"}</button>
          </>
        ) : null}
        <button
          type="button"
          className="fits-chip"
          aria-label="Fits selected slot"
          aria-pressed={props.fitsSlot}
          onClick={() => {
            const next = !props.fitsSlot;
            setFitsOverride(next);
            props.onFitsSlot(next);
          }}
        >
          Fits
        </button>
        <label className="lock-toggle">
          <input type="checkbox" aria-label="Show locked" checked={props.showLocked} onChange={(event) => props.onShowLocked(event.target.checked)} />
          Locked
        </label>
        <div className="view-toggle" role="group" aria-label="Palette view">
          <button type="button" aria-pressed={view === "rows"} aria-label="Rows" onClick={() => setView("rows")}>≡</button>
          <button type="button" aria-pressed={view === "grid"} aria-label="Grid" onClick={() => setView("grid")}>▦</button>
        </div>
      </header>
      <input
        ref={props.searchRef}
        aria-label="Search parts"
        placeholder="Search parts…"
        value={props.query}
        onChange={(event) => props.onQuery(event.target.value)}
      />
      <div className="chip-bar">
      <div className="chips" role="toolbar" aria-label="Part filters" ref={chips}>
        <button type="button" aria-pressed={category === null} onClick={() => setCategory(null)}>All</button>
        {categories.map((item, index) => (
          <button
            key={item}
            type="button"
            data-chip={item}
            hidden={index >= visibleChips}
            aria-pressed={category === item}
            onClick={() => setCategory(item)}
          >
            {item}
          </button>
        ))}
        {hiddenChips.length > 0 ? (
          <div className="chip-overflow">
            <button type="button" aria-label="More categories" aria-expanded={overflowOpen} onClick={() => setOverflowOpen((open) => !open)}>▾</button>
          </div>
        ) : null}
      </div>
      {overflowOpen && hiddenChips.length > 0 ? (
        <div className="chip-menu" role="menu">
          {hiddenChips.map((item) => (
            <button key={item} type="button" role="menuitem" aria-pressed={category === item} onClick={() => { setCategory(item); setOverflowOpen(false); }}>{item}</button>
          ))}
        </div>
      ) : null}
      </div>
      {view === "rows" ? (
        <div className="part-columns" role="row">
          {([
            ["name", "Name"],
            ["mass", "Mass"],
            ["cost", "Cost"],
            ["tech", "Tech"],
            ["keyStat", "Key stat"],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-label={`Sort by ${label}`}
              aria-pressed={sort === key}
              onClick={() => {
                if (sort === key) setDirection((current) => current === "asc" ? "desc" : "asc");
                else {
                  setSort(key);
                  setDirection("asc");
                }
              }}
            >
              {label}{sort === key ? (direction === "asc" ? " ▴" : " ▾") : ""}
            </button>
          ))}
        </div>
      ) : null}
      <ul ref={list} className={view === "grid" ? "part-grid" : "part-rows"} onKeyDown={move} onScroll={hideTip}>
        {shown.map((part) => (
          <li key={part.id}>
            <button
              type="button"
              data-part-id={part.id}
              className={props.armed === part.id ? "part-row armed-part" : "part-row"}
              disabled={!part.available}
              onClick={(event) => {
                if (event.detail > 1) return;
                props.onPick(part, { shiftKey: event.shiftKey, ctrlKey: event.ctrlKey || event.metaKey });
              }}
              onDoubleClick={() => props.onFill(part)}
              onFocus={(event) => scheduleTip(part, event.currentTarget)}
              onBlur={hideTip}
              onPointerEnter={(event) => scheduleTip(part, event.currentTarget)}
              onPointerLeave={hideTip}
              onPointerDown={(event) => props.onPointerDown(part, event)}
              onContextMenu={(event) => {
                event.preventDefault();
                pin(part);
              }}
            >
              <PartIcon image={part.image} size="sm" category={part.category} />
              <span className="marker-chip">{slotMarker(part.slotType ?? part.category)}</span>
              <span className="part-name">{view === "grid" ? part.name : part.headline}</span>
              <span className="part-value">{valueOf(part, sort)}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className={pinOpen ? "selected-part open" : "selected-part"}>
        <button type="button" aria-expanded={pinOpen} onClick={() => setPinOpen((open) => !open)}>
          {pinned ? `Selected part: ${pinned.name}` : "Selected part"}
        </button>
        {pinOpen && pinned ? (
          <article aria-label="Pinned part details">
            <p>{pinned.description}</p>
            <ul>
              {pinned.statRows.map((row) => <li key={row.label}>{row.label}: {row.value}</li>)}
            </ul>
          </article>
        ) : null}
      </div>
      {tipPart ? (
        <article
          ref={tip}
          className="part-tooltip"
          aria-label="Part details"
          style={{ left: tipPos.left, top: tipPos.top }}
        >
          <h3>{tipPart.name}</h3>
          <p>{tipPart.description}</p>
          <ul>
            {tipPart.statRows.map((row) => <li key={row.label}>{row.label}: {row.value}</li>)}
          </ul>
          <p className="meta">Tech {techText(tipPart)}</p>
          <p className="meta">{requirementText(tipPart)}</p>
          <p className="tooltip-hint">{HINT}</p>
        </article>
      ) : null}
    </section>
  );
}

function valueOf(part: PartCard, sort: PartSort): string {
  if (sort === "cost") return `Re ${part.discounted.resources}`;
  if (sort === "tech") return `Tech ${techLevel(part)}`;
  if (sort === "keyStat") return String(keyStatValue(part));
  return `${part.mass} kT`;
}

function techText(part: PartCard): string {
  return Object.entries(part.techLevel).filter(([, level]) => level > 0).map(([field, level]) => `${field} ${level}`).join(", ") || "none";
}

function requirementText(part: PartCard): string {
  const bits = [
    ...part.requires.requiresPRT,
    ...part.requires.requiresLRT,
    part.reason,
  ].filter((item): item is string => Boolean(item));
  return bits.length > 0 ? bits.join(", ") : "No extra requirements";
}
