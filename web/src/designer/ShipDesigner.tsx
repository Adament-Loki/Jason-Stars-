import { useEffect, useState } from "react";
import type { DesignMessage, DesignSpec, DesignSummary, ShipDesign } from "@jason-stars/contracts";
import { ApiError } from "../api";
import { copyDesign, createDesign, deleteDesign, fetchDesigns, fetchHulls, fetchParts, previewDesign, updateDesign, type HullCard, type PartCard } from "./api";
import { DesignList } from "./DesignList";
import { HullPicker } from "./HullPicker";
import { HullSchematic } from "./HullSchematic";
import { PartList } from "./PartList";
import { StatsPanel } from "./StatsPanel";
import "./designer.css";

const SHIP_LIMIT = 16;
const STARBASE_LIMIT = 10;

export function ShipDesigner(props: { onClose: () => void }) {
  const [kind, setKind] = useState<"ship" | "starbase">("ship");
  const [theme, setTheme] = useState<"classic" | "dark">("classic");
  const [designs, setDesigns] = useState<DesignSummary[]>([]);
  const [hulls, setHulls] = useState<HullCard[]>([]);
  const [parts, setParts] = useState<PartCard[]>([]);
  const [catalog, setCatalog] = useState<PartCard[]>([]);
  const [draft, setDraft] = useState<ShipDesign | null>(null);
  const [baseline, setBaseline] = useState<string>("");
  const [spec, setSpec] = useState<DesignSpec | null>(null);
  const [messages, setMessages] = useState<DesignMessage[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [armed, setArmed] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [partQuery, setPartQuery] = useState("");
  const [showLocked, setShowLocked] = useState(false);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const hull = hulls.find((item) => item.id === draft?.hullId) ?? null;

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchDesigns(kind), fetchHulls()])
      .then(([nextDesigns, nextHulls]) => {
        if (cancelled) return;
        setDesigns(nextDesigns);
        setHulls(nextHulls);
        const first = nextDesigns[0];
        if (first) adopt(first);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(messageOf(reason));
      });
    return () => {
      cancelled = true;
    };
  }, [kind]);

  useEffect(() => {
    if (!draft) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void previewDesign(draft)
        .then((result) => {
          if (cancelled) return;
          setSpec(result.spec);
          setMessages(result.messages);
        })
        .catch((reason: unknown) => {
          if (!cancelled) setError(messageOf(reason));
        });
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [draft]);

  useEffect(() => {
    if (!draft) return;
    let cancelled = false;
    fetchParts(draft.hullId, null, true)
      .then((next) => {
        if (!cancelled) setCatalog(next);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [draft?.hullId]);

  useEffect(() => {
    if (!draft) return;
    let cancelled = false;
    fetchParts(draft.hullId, selectedSlot, showLocked)
      .then((next) => {
        if (!cancelled) setParts(next);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(messageOf(reason));
      });
    return () => {
      cancelled = true;
    };
  }, [draft?.hullId, selectedSlot, showLocked]);

  function adopt(design: DesignSummary) {
    const next = strip(design);
    setDraft(next);
    setBaseline(signature(next));
    setSpec(design.spec);
    setMessages(design.messages);
    setSelectedSlot(null);
    setArmed(null);
    setError(null);
  }

  function guard(): boolean {
    if (!draft || signature(draft) === baseline) return true;
    return window.confirm("Discard unsaved changes?");
  }

  async function chooseSlot(index: number) {
    if (!draft || !hull) return;
    setSelectedSlot(index);
    if (!armed) return;
    const fitting = await fetchParts(draft.hullId, index, true);
    const part = fitting.find((item) => item.id === armed && item.available);
    const slot = hull.slots[index];
    if (!part || !slot) return;
    place(index, part.id, slot.count);
    setArmed(null);
  }

  function choosePart(part: PartCard) {
    if (!draft || !hull || !part.available) return;
    if (selectedSlot !== null) {
      const slot = hull.slots[selectedSlot];
      if (!slot) return;
      place(selectedSlot, part.id, slot.count);
      setArmed(null);
      return;
    }
    setArmed((current) => (current === part.id ? null : part.id));
  }

  function place(index: number, partId: string, quantity: number) {
    setDraft((current) => (current ? { ...current, slots: withSlot(current.slots, index, partId, quantity) } : current));
  }

  function changeQuantity(index: number, quantity: number) {
    if (!draft || !hull) return;
    const slot = hull.slots[index];
    const current = draft.slots.find((item) => item.slotIndex === index);
    if (!slot || !current?.partId) return;
    const next = Math.max(0, Math.min(slot.count, Math.trunc(quantity) || 0));
    place(index, current.partId, next);
  }

  async function save() {
    if (!draft) return;
    setBusy(true);
    setError(null);
    try {
      const exists = designs.some((design) => design.id === draft.id);
      const saved = exists ? await updateDesign(draft) : await createDesign({ ...draft, id: "" });
      const next = await fetchDesigns(kind);
      setDesigns(next);
      adopt(saved);
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  }

  function cancel() {
    const current = designs.find((design) => design.id === draft?.id);
    if (current) adopt(current);
    else if (designs[0]) adopt(designs[0]);
  }

  async function copy() {
    if (!draft?.id || !guard()) return;
    setBusy(true);
    try {
      const saved = await copyDesign(draft.id);
      setDesigns(await fetchDesigns(kind));
      adopt(saved);
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!draft?.id) return;
    const summary = designs.find((design) => design.id === draft.id);
    const ships = summary?.existing ?? 0;
    const text = ships > 0 ? `Delete ${draft.name}? This destroys ${ships} ships and recovers no minerals.` : `Delete ${draft.name}?`;
    if (!window.confirm(text)) return;
    setBusy(true);
    try {
      await deleteDesign(draft.id, ships > 0);
      const next = await fetchDesigns(kind);
      setDesigns(next);
      if (next[0]) adopt(next[0]);
      else setDraft(null);
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  }

  function startFrom(nextHull: HullCard) {
    const fresh: ShipDesign = {
      id: "",
      empireId: "demo",
      kind: nextHull.kind,
      name: nextHull.name,
      notes: "",
      hullId: nextHull.id,
      imageIndex: 0,
      slots: [],
      version: 0,
      createdTurn: 0,
      libraryVersion: "",
      ownerKind: "own",
      obsolete: false,
    };
    setDraft(fresh);
    setBaseline("");
    setPicking(false);
    setSelectedSlot(null);
    setArmed(null);
  }

  const locked = designs.find((design) => design.id === draft?.id)?.locked === true;

  return (
    <div className={`designer ${theme}`}>
      <div className="designer-frame">
        <header className="designer-title">
          <h1>Ship & Starbase Designer</h1>
          <div className="title-actions">
            <button type="button" aria-pressed={kind === "ship"} onClick={() => guard() && setKind("ship")}>Ships</button>
            <button type="button" aria-pressed={kind === "starbase"} onClick={() => guard() && setKind("starbase")}>Starbases</button>
            <button type="button" onClick={() => setTheme((current) => (current === "classic" ? "dark" : "classic"))}>
              {theme === "classic" ? "Dark" : "Classic"}
            </button>
            <button type="button" onClick={props.onClose}>Close</button>
          </div>
        </header>
        {error ? <p className="banner" role="alert">{error}</p> : null}
        <div className="designer-grid">
          <div className="designer-side">
            <DesignList
              designs={designs}
              limit={kind === "ship" ? SHIP_LIMIT : STARBASE_LIMIT}
              selectedId={draft?.id ?? ""}
              query={query}
              onQuery={setQuery}
              onSelect={(design) => {
                if (guard()) adopt(design);
              }}
              onNew={() => setPicking(true)}
              onCopy={() => void copy()}
              onDelete={() => void remove()}
            />
            <PartList
              parts={parts}
              query={partQuery}
              showLocked={showLocked}
              armed={armed}
              onQuery={setPartQuery}
              onShowLocked={setShowLocked}
              onPick={choosePart}
            />
          </div>
          <section className="stage" aria-label="Hull">
            {draft && hull ? (
              <>
                <div className="name-row">
                  <h2>{hull.name}</h2>
                  <label>
                    Name
                    <input
                      aria-label="Design name"
                      value={draft.name}
                      disabled={locked}
                      onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                    />
                  </label>
                </div>
                <HullSchematic
                  hull={hull}
                  slots={draft.slots}
                  parts={catalog}
                  selected={selectedSlot}
                  armed={armed}
                  onSelect={(index) => void chooseSlot(index)}
                  onQuantity={changeQuantity}
                />
                <ul className="messages">
                  {messages.map((message, index) => (
                    <li key={`${message.code}-${index}`} className={message.level}>{message.level === "error" ? "Error" : "Warning"}: {message.message}</li>
                  ))}
                </ul>
                <div className="row-actions">
                  <button type="button" onClick={cancel} disabled={busy}>Cancel</button>
                  <button type="button" onClick={() => void save()} disabled={busy || locked}>{locked ? "Locked" : "Save"}</button>
                </div>
              </>
            ) : <p>Choose a design or a hull.</p>}
          </section>
          <StatsPanel spec={spec} />
        </div>
        {picking ? <HullPicker hulls={hulls} kind={kind} onPick={startFrom} onClose={() => setPicking(false)} /> : null}
      </div>
    </div>
  );
}

function strip(design: DesignSummary): ShipDesign {
  return {
    id: design.id,
    empireId: design.empireId,
    kind: design.kind,
    name: design.name,
    notes: design.notes,
    hullId: design.hullId,
    imageIndex: design.imageIndex,
    slots: design.slots,
    version: design.version,
    createdTurn: design.createdTurn,
    libraryVersion: design.libraryVersion,
    ownerKind: design.ownerKind,
    obsolete: design.obsolete,
  };
}

function withSlot(slots: ShipDesign["slots"], index: number, partId: string, quantity: number): ShipDesign["slots"] {
  const next = slots.filter((slot) => slot.slotIndex !== index);
  if (quantity > 0) next.push({ slotIndex: index, partId, quantity });
  next.sort((left, right) => left.slotIndex - right.slotIndex);
  return next;
}

function signature(design: ShipDesign): string {
  return JSON.stringify({ name: design.name, hullId: design.hullId, slots: design.slots, imageIndex: design.imageIndex });
}

function messageOf(reason: unknown): string {
  if (reason instanceof ApiError) return reason.message;
  return reason instanceof Error ? reason.message : "The designer could not load.";
}
