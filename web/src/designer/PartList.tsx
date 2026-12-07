import type { PartCard } from "./api";

export function PartList(props: {
  parts: PartCard[];
  query: string;
  showLocked: boolean;
  armed: string | null;
  onQuery: (value: string) => void;
  onShowLocked: (value: boolean) => void;
  onPick: (part: PartCard) => void;
}) {
  const shown = props.parts.filter((part) => part.name.toLowerCase().includes(props.query.trim().toLowerCase()));
  return (
    <section className="part-list" aria-label="Components">
      <header><h2>Components</h2></header>
      <input aria-label="Search parts" placeholder="Search parts…" value={props.query} onChange={(event) => props.onQuery(event.target.value)} />
      <label className="lock-toggle">
        <input type="checkbox" checked={props.showLocked} onChange={(event) => props.onShowLocked(event.target.checked)} />
        Show locked
      </label>
      <ul>
        {shown.map((part) => (
          <li key={part.id}>
            <button
              type="button"
              className={props.armed === part.id ? "armed-part" : undefined}
              disabled={!part.available}
              onClick={() => props.onPick(part)}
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
