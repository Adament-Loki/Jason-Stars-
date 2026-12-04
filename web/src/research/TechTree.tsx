import { useEffect, useMemo, useState } from "react";
import { FIELD_LABEL, FIELDS, type Field } from "@jason-stars/engine/research/client";
import { ApiError } from "../api";
import { fetchPart, fetchTree, focusPart, type PartDocument, type TreePart } from "./api";

const GROUPS = [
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
  "Combined Parts",
  "Ship Hulls",
  "Starbase Hulls",
];

export function TechTree({ onChanged }: { onChanged: () => void }) {
  const [text, setText] = useState("");
  const [field, setField] = useState("");
  const [group, setGroup] = useState("");
  const [state, setState] = useState("");
  const [showUnusable, setShowUnusable] = useState(false);
  const [combined, setCombined] = useState(false);
  const [planetary, setPlanetary] = useState(false);
  const [mode, setMode] = useState<"timeline" | "categories" | "path">("timeline");
  const [parts, setParts] = useState<TreePart[]>([]);
  const [levels, setLevels] = useState<Record<string, number>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<PartDocument["part"] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const query = new URLSearchParams();
    if (text.trim()) query.set("text", text.trim());
    if (field) query.set("field", field);
    if (group) query.set("category", group);
    if (state) query.set("state", state);
    if (showUnusable) query.set("showUnusable", "1");
    if (combined) query.set("combined", "1");
    if (planetary) query.set("planetary", "1");
    let cancelled = false;
    const timer = window.setTimeout(() => {
      fetchTree(query)
        .then((document) => {
          if (cancelled) return;
          setParts(document.parts);
          setLevels(document.levels);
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
  }, [text, field, group, state, showUnusable, combined, planetary]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    fetchPart(selectedId)
      .then((document) => {
        if (!cancelled) setDetail(document.part);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(messageOf(reason));
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, parts]);

  const grouped = useMemo(() => {
    const buckets = new Map<string, TreePart[]>();
    for (const part of parts) {
      const list = buckets.get(part.group) ?? [];
      list.push(part);
      buckets.set(part.group, list);
    }
    for (const list of buckets.values()) list.sort((a, b) => a.missingLevels - b.missingLevels || a.name.localeCompare(b.name));
    return buckets;
  }, [parts]);

  async function researchThis() {
    if (!detail || !detail.researchable || !detail.available) return;
    setError(null);
    try {
      await focusPart(detail.id);
      setNotice(`Allocation set for ${detail.name}.`);
      onChanged();
    } catch (reason) {
      setError(messageOf(reason));
    }
  }

  return (
    <div className="tree">
      <form className="tree-filters" onSubmit={(event) => event.preventDefault()}>
        <label>
          Search
          <input value={text} onChange={(event) => setText(event.target.value)} aria-label="Search parts" />
        </label>
        <label>
          Field
          <select value={field} onChange={(event) => setField(event.target.value)}>
            <option value="">Any field</option>
            {FIELDS.map((name) => (
              <option key={name} value={name}>
                {FIELD_LABEL[name]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Category
          <select value={group} onChange={(event) => setGroup(event.target.value)}>
            <option value="">Any category</option>
            {GROUPS.map((name) => (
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

      <div className="tree-modes" role="tablist" aria-label="Tech tree layout">
        {(
          [
            ["timeline", "Timeline"],
            ["categories", "Categories"],
            ["path", "Path"],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={mode === id} onClick={() => setMode(id)}>
            {label}
          </button>
        ))}
      </div>

      {error ? <p className="research-error" role="alert">{error}</p> : null}
      {notice ? <p className="tree-notice" role="status">{notice}</p> : null}

      <div className="tree-body">
        <div className="tree-main">
          {mode === "timeline" ? <Timeline parts={parts} levels={levels} selectedId={selectedId} onSelect={setSelectedId} /> : null}
          {mode === "categories" ? <Categories grouped={grouped} selectedId={selectedId} onSelect={setSelectedId} /> : null}
          {mode === "path" ? <PathGraph detail={detail} /> : null}
        </div>
        <PartPanel detail={detail} onResearch={() => void researchThis()} />
      </div>
    </div>
  );
}

function Timeline({
  parts,
  levels,
  selectedId,
  onSelect,
}: {
  parts: TreePart[];
  levels: Record<string, number>;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="lanes" role="group" aria-label="Research timeline">
      <StartingParts parts={parts} selectedId={selectedId} onSelect={onSelect} />
      {FIELDS.map((field) => (
        <div key={field} className="lane">
          <div className="lane-label">
            {FIELD_LABEL[field]}
            <span> now {levels[field] ?? 0}</span>
          </div>
          <div className="lane-track">
            {Array.from({ length: 43 }, (_, level) => {
              const marks = parts.filter((part) => (part.required[field] ?? 0) === level && level > 0);
              const current = (levels[field] ?? 0) === level;
              return (
                <div key={level} className={current ? "lane-cell current" : "lane-cell"}>
                  {marks.map((part) => (
                    <PartMark key={part.id} part={part} selected={selectedId === part.id} onSelect={onSelect} />
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function StartingParts({
  parts,
  selectedId,
  onSelect,
}: {
  parts: TreePart[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const starting = parts.filter((part) => FIELDS.every((field) => (part.required[field] ?? 0) === 0));
  if (starting.length === 0) return null;
  return (
    <div className="lane">
      <div className="lane-label">Available at the start</div>
      <div className="starting-parts">
        {starting.map((part) => (
          <PartMark key={part.id} part={part} selected={selectedId === part.id} onSelect={onSelect} />
        ))}
      </div>
    </div>
  );
}

function Categories({
  grouped,
  selectedId,
  onSelect,
}: {
  grouped: Map<string, TreePart[]>;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const names = GROUPS.filter((name) => grouped.has(name));
  return (
    <div className="categories">
      {names.map((name) => (
        <section key={name}>
          <h3>{name}</h3>
          <ul>
            {(grouped.get(name) ?? []).map((part) => (
              <li key={part.id}>
                <PartMark part={part} selected={selectedId === part.id} onSelect={onSelect} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function PathGraph({ detail }: { detail: PartDocument["part"] | null }) {
  if (!detail) return <p>Select a part to see the path from your current levels.</p>;
  const steps = detail.path.steps;
  return (
    <div className="path-graph">
      <ol>
        {steps.length === 0 ? <li>Every requirement is already met.</li> : null}
        {steps.map((step) => (
          <li key={step.field}>
            {step.label}: level {step.from} to {step.to}
          </li>
        ))}
      </ol>
      <svg viewBox={`0 0 ${Math.max(240, steps.length * 140)} 80`} role="img" aria-label="Path to the selected part">
        {steps.map((step, index) => (
          <g key={step.field} transform={`translate(${20 + index * 140}, 20)`}>
            {index > 0 ? <line x1={-80} y1={16} x2={0} y2={16} /> : null}
            <rect width="110" height="32" rx="6" />
            <text x="8" y="20">
              {step.label} {step.to}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

function PartPanel({ detail, onResearch }: { detail: PartDocument["part"] | null; onResearch: () => void }) {
  if (!detail) return <aside className="part-panel">Select a part.</aside>;
  return (
    <aside className="part-panel" aria-live="polite">
      <div className="part-art" aria-hidden="true">
        {detail.group.slice(0, 1)}
      </div>
      <h3>{detail.name}</h3>
      <p>{detail.description}</p>
      <p>
        <StateLabel part={detail} />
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

function PartMark({ part, selected, onSelect }: { part: TreePart; selected: boolean; onSelect: (id: string) => void }) {
  return (
    <button
      type="button"
      className={`mark ${part.state} ${part.multi ? "square" : "round"} ${part.available ? "" : "unusable"}`}
      aria-pressed={selected}
      aria-label={`${part.name}, ${part.state}${part.multi ? ", several fields" : ", one field"}${part.reason ? `, ${part.reason}` : ""}`}
      onClick={() => onSelect(part.id)}
    >
      {part.fresh ? "New " : ""}
      {part.name}
    </button>
  );
}

function StateLabel({ part }: { part: TreePart }) {
  if (!part.available) return <>Cannot use</>;
  if (part.state === "researched") return <>Researched</>;
  if (part.state === "soon") return <>Available soon</>;
  if (part.state === "special") return <>Special</>;
  return <>Locked</>;
}

function messageOf(reason: unknown): string {
  if (reason instanceof ApiError) return reason.message;
  return "Could not reach the server.";
}
