import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { RACE_ICON_COUNT, raceIconId, racePortraitIndex } from "@jason-stars/engine/race";

const COLUMNS = 5;

function portraitUrl(id: string): string {
  return `/images/races/portraits/128/${id}.png`;
}

function step(current: number, key: string): number | null {
  if (key === "ArrowRight") return Math.min(RACE_ICON_COUNT - 1, current + 1);
  if (key === "ArrowLeft") return Math.max(0, current - 1);
  if (key === "ArrowDown") return Math.min(RACE_ICON_COUNT - 1, current + COLUMNS);
  if (key === "ArrowUp") return Math.max(0, current - COLUMNS);
  return null;
}

export function PortraitPicker({
  selected,
  onChoose,
  onCancel,
}: {
  selected: number;
  onChoose: (index: number) => void;
  onCancel: () => void;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const initial = racePortraitIndex(selected);
  const cursor = useRef(initial);
  const [active, setActive] = useState(initial);

  useEffect(() => {
    const node = dialogRef.current;
    if (!node) return;
    if (!node.open) node.showModal();
    buttonRefs.current[cursor.current]?.focus();
    return () => {
      if (node.open) node.close();
    };
  }, []);

  function onKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
      return;
    }
    const next = step(cursor.current, event.key);
    if (next === null) return;
    event.preventDefault();
    cursor.current = next;
    setActive(next);
    buttonRefs.current[next]?.focus();
  }

  return (
    <dialog
      ref={dialogRef}
      className="icon-picker-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      onKeyDown={onKeyDown}
    >
      <h2 id={titleId}>Select race portrait</h2>
      <div className="portrait-grid" role="radiogroup" aria-label="Portrait">
        {Array.from({ length: RACE_ICON_COUNT }, (_, index) => {
          const id = raceIconId(index);
          const checked = index === initial;
          return (
            <button
              key={id}
              ref={(node) => {
                buttonRefs.current[index] = node;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-label={`Portrait ${index + 1}`}
              className={index === active ? "is-active" : ""}
              onClick={() => onChoose(index)}
            >
              <img src={portraitUrl(id)} alt="" width={56} height={56} />
              <span className="portrait-num" aria-hidden="true">
                {index + 1}
              </span>
            </button>
          );
        })}
      </div>
      <button type="button" className="secondary" onClick={onCancel}>
        Cancel
      </button>
    </dialog>
  );
}
