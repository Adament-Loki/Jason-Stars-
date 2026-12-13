import { useEffect, useId, useRef } from "react";
import { RANDOM_EVENT_KINDS, type EventRate, type RandomEventSettings } from "@jason-stars/contracts";
import {
  EVENT_DESCRIPTIONS,
  EVENT_LABELS,
  EVENT_PRESET_NAMES,
  eventPreset,
} from "@jason-stars/engine/events/client";
import "./events.css";

const RATES: readonly EventRate[] = ["off", "low", "medium", "high"];
const RATE_LABELS: Record<EventRate, string> = {
  off: "Off",
  low: "Low",
  medium: "Medium",
  high: "High",
};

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

  function setRate(kind: (typeof RANDOM_EVENT_KINDS)[number], rate: EventRate) {
    onChange({ ...settings, rates: { ...settings.rates, [kind]: rate } });
  }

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
        <div className="events-presets">
          {EVENT_PRESET_NAMES.map((preset) => (
            <button key={preset.id} type="button" className="secondary" onClick={() => onChange(eventPreset(preset.id))}>
              {preset.label}
            </button>
          ))}
        </div>
        <div className="events-list">
          {RANDOM_EVENT_KINDS.map((kind) => (
            <fieldset key={kind} className="events-row">
              <legend>{EVENT_LABELS[kind]}</legend>
              <p>{EVENT_DESCRIPTIONS[kind]}</p>
              <div className="rate-choice">
                {RATES.map((rate) => (
                  <label key={rate}>
                    <input
                      type="radio"
                      name={`event-rate-${kind}`}
                      value={rate}
                      checked={settings.rates[kind] === rate}
                      onChange={() => setRate(kind, rate)}
                    />
                    <span>{RATE_LABELS[rate]}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      </form>
    </dialog>
  );
}
