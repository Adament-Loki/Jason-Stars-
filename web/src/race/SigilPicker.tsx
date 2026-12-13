import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { RACE_ICON_COUNT, raceIconId, sigilId } from "@jason-stars/engine/race";

const LAST = RACE_ICON_COUNT;

function sigilUrl(id: string): string {
  return `/images/races/sigils/128/${id}.png`;
}

function step(current: number, key: string): number | null {
  if (key === "ArrowRight") return Math.min(LAST, current + 1);
  if (key === "ArrowLeft") return Math.max(0, current - 1);
  if (key === "ArrowDown") {
    if (current === 0) return 1;
    return Math.min(LAST, current + 5);
  }
  if (key === "ArrowUp") {
    if (current <= 5) return 0;
    return current - 5;
  }
  return null;
}

export function SigilPicker({
  selected,
  onChoose,
  onCancel,
}: {
  selected: number | null;
  onChoose: (index: number | null) => void;
  onCancel: () => void;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const initial = selected !== null && Number.isInteger(selected) && selected >= 0 && selected < RACE_ICON_COUNT ? selected + 1 : 0;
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
      <h2 id={titleId}>Choose sigil</h2>
      <div role="radiogroup" aria-label="Sigil">
        <button
          ref={(node) => {
            buttonRefs.current[0] = node;
          }}
          type="button"
          role="radio"
          className={active === 0 ? "picker-match is-active" : "picker-match"}
          aria-checked={selected === null}
          onClick={() => onChoose(null)}
        >
          Match portrait (default)
        </button>
        <div className="sigil-grid">
          {Array.from({ length: RACE_ICON_COUNT }, (_, index) => {
            const id = sigilId(index);
            const cursorIndex = index + 1;
            return (
              <button
                key={id}
                ref={(node) => {
                  buttonRefs.current[cursorIndex] = node;
                }}
                type="button"
                role="radio"
                aria-checked={selected === index}
                aria-label={`Sigil ${index + 1}`}
                className={cursorIndex === active ? "is-active" : ""}
                onClick={() => onChoose(index)}
              >
                <img src={sigilUrl(raceIconId(index))} alt="" width={32} height={32} />
              </button>
            );
          })}
        </div>
      </div>
      <button type="button" className="secondary" onClick={onCancel}>
        Cancel
      </button>
    </dialog>
  );
}
