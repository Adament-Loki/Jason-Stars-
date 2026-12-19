import { useEffect, useRef, useState } from "react";
import type { DesignSummary } from "@jason-stars/contracts";

export function DesignList(props: {
  designs: DesignSummary[];
  limit: number;
  selectedId: string;
  query: string;
  hidden: boolean;
  onHidden: (hidden: boolean) => void;
  onQuery: (value: string) => void;
  onSelect: (design: DesignSummary) => void;
  onNew: () => void;
  onCopy: () => void;
  onDelete: () => void;
}) {
  const [searching, setSearching] = useState(false);
  const selected = useRef<HTMLButtonElement>(null);
  const shown = props.designs.filter((design) => design.name.toLowerCase().includes(props.query.trim().toLowerCase()));

  useEffect(() => {
    selected.current?.scrollIntoView({ block: "nearest" });
  }, [props.selectedId, props.hidden, searching]);

  return (
    <section className={props.hidden ? "design-list collapsed" : searching ? "design-list searching" : "design-list"} aria-label="Designs">
      <header>
        <h2>Designs ({props.designs.length}/{props.limit})</h2>
        <button type="button" aria-label="Search designs toggle" aria-pressed={searching} onClick={() => setSearching((current) => !current)}>⌕</button>
        <button type="button" aria-expanded={!props.hidden} onClick={() => props.onHidden(!props.hidden)}>{props.hidden ? "Show" : "Hide"}</button>
      </header>
      {searching && !props.hidden ? (
        <input aria-label="Search designs" placeholder="Search…" value={props.query} onChange={(event) => props.onQuery(event.target.value)} />
      ) : null}
      {props.hidden ? null : (
        <>
          <ul>
            {shown.map((design) => {
              const invalid = design.messages.some((message) => message.level === "error");
              const current = design.id === props.selectedId;
              return (
                <li key={design.id}>
                  <button
                    ref={current ? selected : undefined}
                    type="button"
                    aria-current={current ? "true" : undefined}
                    onClick={() => props.onSelect(design)}
                  >
                    <span>{design.name}</span>
                    <span className="meta">{invalid ? "Invalid" : `${design.existing}/${design.built}`}{design.locked ? " locked" : ""}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="row-actions">
            <button type="button" title="Start a design from a hull" onClick={props.onNew}>New design...</button>
            <button type="button" onClick={props.onCopy} disabled={!props.selectedId}>Copy</button>
            <button type="button" onClick={props.onDelete} disabled={!props.selectedId}>Delete</button>
          </div>
        </>
      )}
    </section>
  );
}
