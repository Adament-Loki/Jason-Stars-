import { useEffect, useId, useRef } from "react";
import type { RandomEventSettings } from "@jason-stars/contracts";
import { RandomEventsEditor } from "./RandomEventsEditor";
import "./events.css";

export function RandomEventsPanel({
  settings,
  onChange,
  onClose,
}: {
  settings: RandomEventSettings;
  onChange: (settings: RandomEventSettings) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const node = dialogRef.current;
    if (!node) return;
    if (!node.open) node.showModal();
    return () => {
      if (node.open) node.close();
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="events-panel"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onClose();
        }}
      >
        <div className="events-head">
          <div>
            <p className="eyebrow">Universe</p>
            <h2 id={titleId}>Random events</h2>
          </div>
          <button type="button" className="secondary" onClick={onClose}>
            Close
          </button>
        </div>
        <RandomEventsEditor settings={settings} onChange={onChange} />
      </form>
    </dialog>
  );
}
