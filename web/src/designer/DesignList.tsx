import { useEffect, useState } from "react";
import type { DesignSummary } from "@jason-stars/contracts";

const STORAGE = "designer.designsCollapsed";

export function DesignList(props: {
  designs: DesignSummary[];
  limit: number;
  selectedId: string;
  query: string;
  onQuery: (value: string) => void;
  onSelect: (design: DesignSummary) => void;
  onNew: () => void;
  onCopy: () => void;
  onDelete: () => void;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const shown = props.designs.filter((design) => design.name.toLowerCase().includes(props.query.trim().toLowerCase()));

  useEffect(() => {
    setCollapsed(window.localStorage.getItem(STORAGE) === "1");
  }, []);

  function toggle() {
    setCollapsed((current) => {
      window.localStorage.setItem(STORAGE, current ? "0" : "1");
      return !current;
    });
  }

  return (
    <section className={collapsed ? "design-list collapsed" : "design-list"} aria-label="Designs">
      <header>
        <h2>Designs ({props.designs.length}/{props.limit})</h2>
        <button type="button" aria-expanded={!collapsed} onClick={toggle}>{collapsed ? "Show" : "Hide"}</button>
      </header>
      <input aria-label="Search designs" placeholder="Search…" value={props.query} onChange={(event) => props.onQuery(event.target.value)} />
      <ul>
        {shown.map((design) => {
          const invalid = design.messages.some((message) => message.level === "error");
          return (
            <li key={design.id}>
              <button type="button" aria-current={design.id === props.selectedId ? "true" : undefined} onClick={() => props.onSelect(design)}>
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
    </section>
  );
}
