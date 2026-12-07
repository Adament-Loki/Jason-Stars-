import { useRef, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type Ref } from "react";
import type { PartCard } from "./api";

export function PartList(props: {
  parts: PartCard[];
  query: string;
  showLocked: boolean;
  armed: string | null;
  onQuery: (value: string) => void;
  onShowLocked: (value: boolean) => void;
  onPick: (part: PartCard) => void;
  onFill: (part: PartCard) => void;
  onPointerDown: (part: PartCard, event: ReactPointerEvent<HTMLButtonElement>) => void;
  searchRef?: Ref<HTMLInputElement>;
}) {
  const list = useRef<HTMLUListElement>(null);
  const shown = props.parts.filter((part) => part.name.toLowerCase().includes(props.query.trim().toLowerCase()));

  function move(event: KeyboardEvent<HTMLUListElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const buttons = [...(list.current?.querySelectorAll("button") ?? [])];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0) return;
    event.preventDefault();
    const next = buttons[index + (event.key === "ArrowDown" ? 1 : -1)];
    next?.focus();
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
      <label className="lock-toggle">
        <input type="checkbox" checked={props.showLocked} onChange={(event) => props.onShowLocked(event.target.checked)} />
        Show locked
      </label>
      <ul ref={list} onKeyDown={move}>
        {shown.map((part) => (
          <li key={part.id}>
            <button
              type="button"
              className={props.armed === part.id ? "armed-part" : undefined}
              disabled={!part.available}
              onClick={(event) => {
                if (event.detail > 1) return;
                props.onPick(part);
              }}
              onDoubleClick={() => props.onFill(part)}
              onPointerDown={(event) => props.onPointerDown(part, event)}
            >
              <span className={`swatch cat-${part.category.toLowerCase()}`} />
              <span>{part.name}</span>
              <span className="meta">{part.slotType} · Re {part.discounted.resources}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
