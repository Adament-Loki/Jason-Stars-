import type { DesignSummary } from "@jason-stars/contracts";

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
  const shown = props.designs.filter((design) => design.name.toLowerCase().includes(props.query.trim().toLowerCase()));
  return (
    <section className="design-list" aria-label="Designs">
      <header>
        <h2>Designs ({props.designs.length}/{props.limit})</h2>
      </header>
      <input aria-label="Search designs" placeholder="Search…" value={props.query} onChange={(event) => props.onQuery(event.target.value)} />
      <ul>
        {shown.map((design) => (
          <li key={design.id}>
            <button type="button" aria-current={design.id === props.selectedId ? "true" : undefined} onClick={() => props.onSelect(design)}>
              <span>{design.name}</span>
              <span className="meta">{design.existing}/{design.built}{design.locked ? " locked" : ""}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="row-actions">
        <button type="button" onClick={props.onNew}>New from hull</button>
        <button type="button" onClick={props.onCopy} disabled={!props.selectedId}>Copy</button>
        <button type="button" onClick={props.onDelete} disabled={!props.selectedId}>Delete</button>
      </div>
    </section>
  );
}
