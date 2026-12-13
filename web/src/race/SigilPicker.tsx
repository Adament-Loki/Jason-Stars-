import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { GENERIC_SIGIL_COUNT, RACE_ICON_COUNT, SIGIL_COUNT, sigilId } from "@jason-stars/engine/race";

const LAST = SIGIL_COUNT;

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

function SigilButton({
  index,
  active,
  selected,
  buttonRef,
  onChoose,
}: {
  index: number;
  active: number;
  selected: number | null;
  buttonRef: (node: HTMLButtonElement | null) => void;
  onChoose: (index: number) => void;
}) {
  const cursorIndex = index + 1;
  return (
    <button
      ref={buttonRef}
      type="button"
      role="radio"
      aria-checked={selected === index}
      aria-label={`Sigil ${index + 1}`}
      className={cursorIndex === active ? "is-active" : ""}
      onClick={() => onChoose(index)}
    >
      <img src={sigilUrl(sigilId(index))} alt="" width={32} height={32} />
    </button>
  );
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
  const initial = selected !== null && Number.isInteger(selected) && selected >= 0 && selected < SIGIL_COUNT ? selected + 1 : 0;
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
        <h3 className="picker-group">Paired sigils</h3>
        <div className="sigil-grid">
          {Array.from({ length: RACE_ICON_COUNT }, (_, index) => (
            <SigilButton
              key={sigilId(index)}
              index={index}
              active={active}
              selected={selected}
              buttonRef={(node) => {
                buttonRefs.current[index + 1] = node;
              }}
              onChoose={onChoose}
            />
          ))}
        </div>
        <h3 className="picker-group">Generic sigils</h3>
        <div className="sigil-grid">
          {Array.from({ length: GENERIC_SIGIL_COUNT }, (_, offset) => {
            const index = RACE_ICON_COUNT + offset;
            return (
              <SigilButton
                key={sigilId(index)}
                index={index}
                active={active}
                selected={selected}
                buttonRef={(node) => {
                  buttonRefs.current[index + 1] = node;
                }}
                onChoose={onChoose}
              />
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
