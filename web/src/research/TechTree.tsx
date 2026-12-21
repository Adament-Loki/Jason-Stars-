import { useEffect, useMemo, useState } from "react";
import { FIELD_LABEL, FIELDS, type Field } from "@jason-stars/engine/research/client";
import { ApiError } from "../api";
import { TechEditorGate } from "../editor/gate";
import { publishResearchChanged, publishSelection } from "../editor/selection";
import { fetchPart, fetchTree, focusPart, type PartDocument, type TreePart } from "./api";
import { PartIcon } from "./icon";

const TYPES = [
  "Armor",
  "Shields",
  "Beam Weapons",
  "Torpedoes",
  "Bombs",
  "Engines",
  "Scanners",
  "Electrical",
  "Mechanical",
  "Mine Layers",
  "Mining Robots",
  "Orbital",
  "Planetary Defenses",
  "Planetary Scanners",
  "Terraforming",
  "Planetary",
  "Ship Hulls",
  "Starbase Hulls",
];

export function openTechTree(): void {
  const tab = window.open("", "jason-stars-tech-tree");
  if (!tab) return;
  let alreadyOpen = false;
  try {
    alreadyOpen = new URL(tab.location.href).searchParams.get("tech-tree") === "1";
  } catch {
    alreadyOpen = false;
  }
  if (!alreadyOpen) {
    const url = new URL(window.location.href);
    url.searchParams.delete("tech-editor");
    url.searchParams.set("tech-tree", "1");
    tab.location.href = url.toString();
  }
  tab.focus();
}

export function TechTreeWindow(props: { gameId?: string | undefined } = {}) {
  useEffect(() => {
    const previous = document.title;
    document.title = "Tech tree · Jason Stars";
    return () => {
      document.title = previous;
    };
  }, []);

  return (
    <main className="tech-tree-window">
      <header>
        <div>
          <p className="eyebrow">Jason Stars</p>
          <h1>Tech tree</h1>
        </div>
        <TechEditorGate />
      </header>
      <TechTree {...(props.gameId ? { gameId: props.gameId } : {})} onChanged={publishResearchChanged} />
    </main>
  );
}

export function TechTree({ onChanged, gameId }: { onChanged: () => void; gameId?: string | undefined }) {
  const [text, setText] = useState("");
  const [type, setType] = useState("");
  const [state, setState] = useState("");
  const [showUnusable, setShowUnusable] = useState(false);
  const [combined, setCombined] = useState(false);
  const [planetary, setPlanetary] = useState(false);
  const [parts, setParts] = useState<TreePart[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<PartDocument["part"] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const query = new URLSearchParams();
    if (text.trim()) query.set("text", text.trim());
    if (type) query.set("category", type);
    if (state) query.set("state", state);
    if (showUnusable) query.set("showUnusable", "1");
    if (combined) query.set("combined", "1");
    if (planetary) query.set("planetary", "1");
    let cancelled = false;
    const timer = window.setTimeout(() => {
      fetchTree(query, gameId)
        .then((document) => {
          if (cancelled) return;
          setParts(document.parts);
          setError(null);
        })
        .catch((reason: unknown) => {
          if (!cancelled) setError(messageOf(reason));
        });
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [text, type, state, showUnusable, combined, planetary, gameId]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    fetchPart(selectedId, gameId)
      .then((document) => {
        if (!cancelled) setDetail(document.part);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(messageOf(reason));
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, parts, gameId]);

  useEffect(() => {
    if (selectedId) publishSelection(selectedId);
  }, [selectedId]);

  const grouped = useMemo(() => {
    const buckets = new Map<string, TreePart[]>();
    for (const part of parts) {
      const list = buckets.get(part.group) ?? [];
      list.push(part);
      buckets.set(part.group, list);
    }
    for (const list of buckets.values()) {
      list.sort((a, b) => a.sortNumber - b.sortNumber || a.name.localeCompare(b.name));
    }
    return buckets;
  }, [parts]);

  async function researchThis() {
    if (!detail || !detail.researchable || !detail.available) return;
    setError(null);
    try {
      await focusPart(detail.id, gameId);
      setNotice(`Allocation set for ${detail.name}.`);
      onChanged();
    } catch (reason) {
      setError(messageOf(reason));
    }
  }

  const names = TYPES.filter((name) => grouped.has(name));

  return (
    <div className="tree">
      <form className="tree-filters" onSubmit={(event) => event.preventDefault()}>
        <label>
          Search
          <input value={text} onChange={(event) => setText(event.target.value)} aria-label="Search parts" />
        </label>
        <label>
          Type
          <select value={type} aria-label="Component type" onChange={(event) => setType(event.target.value)}>
            <option value="">All types</option>
            {TYPES.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          State
          <select value={state} onChange={(event) => setState(event.target.value)}>
            <option value="">Any state</option>
            <option value="researched">Researched</option>
            <option value="soon">Available soon</option>
            <option value="locked">Locked</option>
            <option value="special">Mystery Trader only</option>
          </select>
        </label>
        <label className="tree-check">
          <input type="checkbox" checked={showUnusable} onChange={(event) => setShowUnusable(event.target.checked)} />
          Show parts my race cannot use
        </label>
        <label className="tree-check">
          <input type="checkbox" checked={combined} onChange={(event) => setCombined(event.target.checked)} />
          New combined parts
        </label>
        <label className="tree-check">
          <input type="checkbox" checked={planetary} onChange={(event) => setPlanetary(event.target.checked)} />
          Planetary/Orbital gated
        </label>
      </form>

      {error ? <p className="research-error" role="alert">{error}</p> : null}
      {notice ? <p className="tree-notice" role="status">{notice}</p> : null}

      <div className="tree-body">
        <div className="tree-main">
          {type ? (
            (grouped.get(type) ?? []).length === 0 ? <p>No parts of this type.</p> : (
              <div className="tech-line" role="list" aria-label={`${type} tech line`}>
                {(grouped.get(type) ?? []).map((part) => (
                  <div key={part.id} role="listitem">
                    <PartButton part={part} selected={selectedId === part.id} onSelect={setSelectedId} />
                  </div>
                ))}
              </div>
            )
          ) : (
            <div className="type-list">
              {names.map((name) => (
                <section key={name} aria-label={name}>
                  <h3>{name}</h3>
                  <ul>
                    {(grouped.get(name) ?? []).map((part) => (
                      <li key={part.id}>
                        <PartButton part={part} selected={selectedId === part.id} onSelect={setSelectedId} />
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </div>
        <PartPanel detail={detail} onResearch={() => void researchThis()} />
      </div>
    </div>
  );
}

function PartButton({ part, selected, onSelect }: { part: TreePart; selected: boolean; onSelect: (id: string) => void }) {
  return (
    <button
      type="button"
      className={`type-row ${part.state} ${part.available ? "" : "unusable"}`}
      aria-pressed={selected}
      onClick={() => onSelect(part.id)}
    >
      <span className="type-sort">{part.sortNumber > 0 ? part.sortNumber : ""}</span>
      <PartIcon image={part.image} />
      <span className="type-name">
        {part.fresh ? "New " : ""}
        {part.name}
        {part.combined ? " · combined" : ""}
      </span>
      <span className="type-state">{stateLabel(part)}</span>
    </button>
  );
}

function PartPanel({ detail, onResearch }: { detail: PartDocument["part"] | null; onResearch: () => void }) {
  if (!detail) return <aside className="part-panel">Select a part.</aside>;
  return (
    <aside className="part-panel" aria-live="polite">
      <PartIcon image={detail.image} size="lg" />
      <h3>{detail.name}</h3>
      <p className="research-meta">{detail.group}{detail.sortNumber > 0 ? ` · slot ${detail.sortNumber}` : ""}</p>
      <p>{detail.description}</p>
      <p>
        {stateLabel(detail)}
        {detail.mt ? " · MT" : ""}
        {detail.fresh ? " · newly unlocked" : ""}
      </p>
      {detail.reason ? <p>{detail.reason}</p> : null}
      {!detail.researchable ? <p>Special: Mystery Trader only</p> : null}
      <p>
        Mass {detail.mass}. Cost {detail.cost.resources} resources, discounted {detail.discounted.resources}.
      </p>
      <ul>
        {FIELDS.filter((field) => (detail.required[field] ?? 0) > 0).map((field) => (
          <li key={field}>
            {FIELD_LABEL[field as Field]} {detail.required[field]}
            {(detail.missing[field] ?? 0) === 0 ? " met" : `, ${detail.missing[field]} short`}
          </li>
        ))}
      </ul>
      {detail.hullRules.length > 0 ? <p>{detail.hullRules.join(". ")}.</p> : null}
      <p>
        Path cost {detail.path.resources.toLocaleString("en-US")} resources
        {detail.path.turns === null ? "." : `, about ${detail.path.turns} turns.`}
      </p>
      <button type="button" onClick={onResearch} disabled={!detail.researchable || !detail.available || detail.state === "researched"}>
        Research this
      </button>
    </aside>
  );
}

function stateLabel(part: TreePart): string {
  if (!part.available) return "Cannot use";
  if (part.state === "researched") return "Researched";
  if (part.state === "soon") return "Soon";
  if (part.state === "special") return "Special";
  return "Locked";
}

function messageOf(reason: unknown): string {
  if (reason instanceof ApiError) return reason.message;
  return "Could not reach the server.";
}
