import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import type { DesignMessage, DesignSpec, DesignerSession, EngineAdvice, DesignSummary, ShipDesign } from "@jason-stars/contracts";
import { ApiError } from "../api";
import { PartIcon } from "../research/icon";
import { copyDesign, createDesign, deleteDesign, fetchDesigns, fetchHulls, fetchParts, fetchSession, previewDesign, updateDesign, upgradeQuote, type HullCard, type PartCard } from "./api";
import { DesignList } from "./DesignList";
import {
  designSignature,
  dropOntoSlot,
  filled,
  firstOpenSlot,
  freeName,
  modeLabel,
  moveStack,
  pushHistory,
  withSlot,
  redoHistory,
  removeFromSlot,
  resetHistory,
  slotAcceptsType,
  undoHistory,
  type History,
  type QuantityMode,
} from "./edits";
import { HullPicker } from "./HullPicker";
import { HullSchematic } from "./HullSchematic";
import { PartList } from "./PartList";
import { StatsPanel } from "./StatsPanel";
import { beginDrag, takeSwallowedClick, type DragSession } from "./useDrag";
import { HullBuilder } from "./HullBuilder";
import "./designer.css";

export function ShipDesigner(props: { host?: "empire" | "standalone"; onClose: () => void }) {
  const host = props.host ?? "empire";
  const base = host === "empire" ? "/api/empire/designs" : "/api/designs";
  const [kind, setKind] = useState<"ship" | "starbase">("ship");
  const [theme, setTheme] = useState<"classic" | "dark">("classic");
  const [designs, setDesigns] = useState<DesignSummary[]>([]);
  const [hulls, setHulls] = useState<HullCard[]>([]);
  const [parts, setParts] = useState<PartCard[]>([]);
  const [catalog, setCatalog] = useState<PartCard[]>([]);
  const [history, setHistory] = useState<History<ShipDesign> | null>(null);
  const [baseline, setBaseline] = useState("");
  const [spec, setSpec] = useState<DesignSpec | null>(null);
  const [advice, setAdvice] = useState<EngineAdvice | null>(null);
  const [ghost, setGhost] = useState<DesignSpec | null>(null);
  const [session, setSession] = useState<DesignerSession | null>(null);
  const [fitsSlot, setFitsSlot] = useState(true);
  const [previewAs, setPreviewAs] = useState(false);
  const [mode, setMode] = useState<"design" | "builder">("design");
  const [messages, setMessages] = useState<DesignMessage[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [armed, setArmed] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [partQuery, setPartQuery] = useState("");
  const [showLocked, setShowLocked] = useState(false);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState<DragSession | null>(null);
  const [announce, setAnnounce] = useState("");
  const [help, setHelp] = useState(false);
  const [details, setDetails] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ index: number; x: number; y: number } | null>(null);
  const [upgradeFrom, setUpgradeFrom] = useState("");
  const [upgradeText, setUpgradeText] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const naming = useRef(false);
  const historyRef = useRef(history);
  historyRef.current = history;

  const draft = history?.present ?? null;
  const hull = hulls.find((item) => item.id === draft?.hullId) ?? null;
  const locked = designs.find((design) => design.id === draft?.id)?.locked === true;

  useEffect(() => {
    let cancelled = false;
    async function load() {
      let reason: unknown = null;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const [nextDesigns, nextHulls, nextSession] = await Promise.all([fetchDesigns(kind, base), fetchHulls(base), fetchSession(base)]);
          if (cancelled) return;
          setDesigns(nextDesigns);
          setHulls(nextHulls);
          setSession(nextSession);
          const first = nextDesigns[0];
          if (first) adopt(first);
          return;
        } catch (caught) {
          reason = caught;
          if (cancelled || attempt === 1) break;
          await new Promise((resolve) => window.setTimeout(resolve, 400));
        }
      }
      if (!cancelled) setError(messageOf(reason));
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [kind, base]);

  useEffect(() => {
    if (!draft) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void previewDesign(draft, base, previewAs ? { prt: session?.prt ?? "JoAT", ignoreTech: false, ignoreTraits: false, unlockHulls: false, techLevels: session?.techLevels } : undefined)
        .then((result) => {
          if (cancelled) return;
          setSpec(result.spec);
          setMessages(result.messages);
          setAdvice(result.engineAdvice);
        })
        .catch((reason: unknown) => {
          if (!cancelled) setError(messageOf(reason));
        });
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [draft, base, previewAs, session]);

  useEffect(() => {
    if (!draft || !drag?.active || !hull) {
      setGhost(null);
      return;
    }
    const next = previewOf(draft, hull, drag);
    if (!next) {
      setGhost(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void previewDesign(next, base)
        .then((result) => {
          if (!cancelled) setGhost(result.spec);
        })
        .catch(() => undefined);
    }, 80);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [draft, drag, hull]);

  useEffect(() => {
    if (!draft) return;
    let cancelled = false;
    fetchParts(draft.hullId, null, true, base)
      .then((next) => {
        if (!cancelled) setCatalog(next);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [draft?.hullId, base]);

  useEffect(() => {
    if (!draft) return;
    let cancelled = false;
    fetchParts(draft.hullId, fitsSlot ? selectedSlot : null, showLocked, base)
      .then((next) => {
        if (!cancelled) setParts(next);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(messageOf(reason));
      });
    return () => {
      cancelled = true;
    };
  }, [draft?.hullId, selectedSlot, showLocked, fitsSlot, base]);

  useEffect(() => {
    if (kind !== "starbase" || !draft || !upgradeFrom) {
      setUpgradeText(null);
      return;
    }
    const previous = designs.find((item) => item.id === upgradeFrom);
    if (!previous) return;
    let cancelled = false;
    void upgradeQuote(strip(previous), draft, base)
      .then((cost) => {
        if (!cancelled) setUpgradeText(`Upgrade from ${previous.name}: Ir ${cost.ironium} Bo ${cost.boranium} Ge ${cost.germanium} Re ${cost.resources}`);
      })
      .catch(() => {
        if (!cancelled) setUpgradeText(null);
      });
    return () => {
      cancelled = true;
    };
  }, [kind, draft, upgradeFrom, designs]);

  function adopt(design: DesignSummary) {
    const next = strip(design);
    naming.current = false;
    setHistory(resetHistory(next));
    setBaseline(designSignature(next));
    setSpec(design.spec);
    setMessages(design.messages);
    setSelectedSlot(null);
    setArmed(null);
    setError(null);
    setMenu(null);
    setDetails(null);
  }

  function commit(next: ShipDesign, coalesce = false) {
    if (locked) return;
    setHistory((current) => {
      if (!current) return resetHistory(next);
      return pushHistory(current, next, (left, right) => designSignature(left) === designSignature(right), coalesce);
    });
  }

  function undo() {
    naming.current = false;
    setHistory((current) => (current ? undoHistory(current) : current));
    setAnnounce("Undid the last change");
  }

  function redo() {
    naming.current = false;
    setHistory((current) => (current ? redoHistory(current) : current));
    setAnnounce("Redid the last change");
  }

  function guard(): boolean {
    if (!draft || designSignature(draft) === baseline) return true;
    return window.confirm("Discard unsaved changes?");
  }

  function chooseSlot(index: number) {
    if (takeSwallowedClick()) return;
    setSelectedSlot(index);
    setMenu(null);
    if (!armed || !draft || !hull || locked) return;
    void place(index, armed, "fill");
  }

  function choosePart(part: PartCard) {
    if (!draft || !hull || !part.available || locked) return;
    if (selectedSlot !== null) {
      void place(selectedSlot, part.id, "fill");
      setArmed(null);
      return;
    }
    setArmed((current) => (current === part.id ? null : part.id));
    setAnnounce(part.id === armed ? "Disarmed" : `${part.name} armed`);
  }

  async function place(index: number, partId: string, mode: QuantityMode) {
    const current = historyRef.current?.present;
    const currentHull = hulls.find((item) => item.id === current?.hullId) ?? null;
    if (!current || !currentHull || locked) return;
    const slot = currentHull.slots[index];
    const part = catalog.find((item) => item.id === partId) ?? parts.find((item) => item.id === partId);
    if (!slot || !part?.available || !slotAcceptsType(slot.type, part.slotType)) {
      setAnnounce(part ? `${part.name} does not fit that slot` : "That part does not fit");
      return;
    }
    const fitting = await fetchParts(current.hullId, index, true, base);
    if (!fitting.some((item) => item.id === partId && item.available)) {
      setAnnounce(`${part.name} is not available for that slot`);
      return;
    }
    const latest = historyRef.current?.present ?? current;
    const slots = dropOntoSlot(latest.slots, index, partId, slot.count, mode);
    commit({ ...latest, slots });
    const quantity = slots.find((item) => item.slotIndex === index)?.quantity ?? 0;
    setSelectedSlot(index);
    setAnnounce(`${slot.type} slot, ${quantity} of ${slot.count} ${part.name}`);
  }

  function changeQuantity(index: number, quantity: number, coalesce = false) {
    const current = historyRef.current?.present;
    if (!current || !hull || locked) return;
    const slot = hull.slots[index];
    const fitted = filled(current.slots, index);
    if (!slot || !fitted?.partId) return;
    const next = Math.max(0, Math.min(slot.count, Number.isFinite(quantity) ? Math.trunc(quantity) : 0));
    const part = catalog.find((item) => item.id === fitted.partId);
    commit({ ...current, slots: withSlot(current.slots, index, fitted.partId, next) }, coalesce);
    setAnnounce(next > 0 ? `${part?.name ?? "Part"}, ${next} of ${slot.count}` : "Removed the stack");
  }

  function removeAt(index: number, mode: QuantityMode) {
    const current = historyRef.current?.present;
    if (!current || locked) return;
    const before = filled(current.slots, index);
    if (!before) return;
    const slots = removeFromSlot(current.slots, index, mode);
    commit({ ...current, slots });
    const after = filled(slots, index);
    setAnnounce(after ? `Removed down to ${after.quantity}` : "Removed the stack");
  }

  async function fillFirst(part: PartCard) {
    const current = historyRef.current?.present;
    if (!current || !hull || !part.available || locked) return;
    const index = firstOpenSlot(hull.slots, current.slots, part.slotType, part.id);
    if (index === null) {
      setAnnounce(`${part.name} has no open slot`);
      return;
    }
    await place(index, part.id, "fill");
  }

  async function finishDrag(session: DragSession) {
    const current = historyRef.current?.present;
    if (!current || !hull || locked) return;
    if (session.source.kind === "slot" && session.over === null) {
      const slots = removeFromSlot(current.slots, session.source.index, session.mode);
      commit({ ...current, slots });
      setAnnounce(session.mode === "fill" ? `Removed ${session.source.name}` : `Removed ${modeLabel(session.mode)} ${session.source.name}`);
      return;
    }
    if (session.over === null) return;
    const dest = hull.slots[session.over];
    if (!dest || !slotAcceptsType(dest.type, session.source.slotType)) {
      setAnnounce(`${session.source.name} does not fit that slot`);
      return;
    }
    if (session.source.kind === "part") {
      await place(session.over, session.source.partId, session.mode);
      return;
    }
    if (session.source.index === session.over) return;
    const sourceSlot = hull.slots[session.source.index];
    const occupant = filled(current.slots, session.over);
    if (occupant?.partId) {
      const other = catalog.find((item) => item.id === occupant.partId);
      if (!sourceSlot || !other || !slotAcceptsType(sourceSlot.type, other.slotType)) {
        setAnnounce("Those slots cannot swap");
        return;
      }
    }
    if (!sourceSlot) return;
    const slots = moveStack(current.slots, session.source.index, session.over, sourceSlot.count, dest.count);
    commit({ ...current, slots });
    setSelectedSlot(session.over);
    setAnnounce(`Moved ${session.source.name}`);
  }

  function startPointer(source: DragSession["source"], event: ReactPointerEvent<HTMLElement>) {
    if (locked) return;
    beginDrag(event, source, setDrag, (session) => {
      void finishDrag(session);
    });
  }

  async function save() {
    const current = historyRef.current?.present;
    if (!current || locked) return;
    setBusy(true);
    setError(null);
    try {
      const exists = designs.some((design) => design.id === current.id);
      const saved = exists ? await updateDesign(current, base) : await createDesign({ ...current, id: "" }, base);
      const next = await fetchDesigns(kind, base);
      setDesigns(next);
      adopt(saved);
      setAnnounce(`Saved ${saved.name}`);
    } catch (reason) {
      setError(messageOf(reason));
      setAnnounce(messageOf(reason));
    } finally {
      setBusy(false);
    }
  }

  function cancel() {
    const current = designs.find((design) => design.id === draft?.id);
    if (current) adopt(current);
    else if (designs[0]) adopt(designs[0]);
    setAnnounce("Reverted unsaved changes");
  }

  async function copy() {
    if (!draft?.id || !guard()) return;
    setBusy(true);
    try {
      const saved = await copyDesign(draft.id, base);
      setDesigns(await fetchDesigns(kind, base));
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
      await deleteDesign(draft.id, ships > 0, base);
      const next = await fetchDesigns(kind, base);
      setDesigns(next);
      if (next[0]) adopt(next[0]);
      else setHistory(null);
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
      name: freeName(nextHull.name, designs.map((design) => design.name), 32),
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
    naming.current = false;
    setHistory(resetHistory(fresh));
    setBaseline("");
    setPicking(false);
    setSelectedSlot(null);
    setArmed(null);
  }

  function onKey(event: ReactKeyboardEvent<HTMLDivElement>) {
    const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") {
      event.preventDefault();
      redo();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      void save();
      return;
    }
    if (event.key === "Escape") {
      setArmed(null);
      setHelp(false);
      setMenu(null);
      setDetails(null);
      return;
    }
    if (typing) return;
    if (event.key === "/") {
      event.preventDefault();
      searchRef.current?.focus();
      return;
    }
    if (event.key === "?") {
      setHelp(true);
      return;
    }
    if (event.key === "i" && selectedSlot !== null && draft) {
      const fitted = filled(draft.slots, selectedSlot);
      const part = catalog.find((item) => item.id === fitted?.partId);
      if (!part) return;
      const text = `${part.name}. Re ${part.discounted.resources}, mass ${part.mass}.`;
      setDetails(text);
      setAnnounce(text);
    }
  }

  const menuPart = menu && draft ? catalog.find((item) => item.id === filled(draft.slots, menu.index)?.partId) : undefined;

  return (
    <div className={`designer ${theme}`} data-host={host} data-ship-cap={session?.shipCap ?? ""} onKeyDown={onKey}>
      <div className="designer-frame">
        <header className="designer-title">
          <h1>Ship & Starbase Designer</h1>
          <div className="title-actions">
            <button type="button" aria-pressed={kind === "ship"} onClick={() => guard() && setKind("ship")}>Ships</button>
            <button type="button" aria-pressed={kind === "starbase"} onClick={() => guard() && setKind("starbase")}>Starbases</button>
            <button type="button" onClick={() => setTheme((current) => (current === "classic" ? "dark" : "classic"))}>
              {theme === "classic" ? "Dark" : "Classic"}
            </button>
            {host === "standalone" && session?.hullBuilder ? (
              <button type="button" aria-pressed={mode === "builder"} onClick={() => setMode((current) => (current === "design" ? "builder" : "design"))}>
                {mode === "design" ? "Hull Builder" : "Design"}
              </button>
            ) : null}
            {host === "standalone" ? (
              <label className="preview-as">
                <input type="checkbox" checked={previewAs} onChange={(event) => setPreviewAs(event.target.checked)} />
                Preview as
              </label>
            ) : null}
            <button type="button" onClick={() => setHelp(true)}>Help</button>
            <button type="button" onClick={props.onClose}>Close</button>
          </div>
        </header>
        {error ? <p className="banner" role="alert">{error}</p> : null}
        {mode === "builder" && host === "standalone" ? <HullBuilder base={base} previewAs={previewAs} onOpenDesign={() => setMode("design")} /> : (
        <div className="designer-grid">
          <div className="designer-side">
            <DesignList
              designs={designs}
              limit={kind === "ship" ? session?.shipCap ?? 0 : session?.starbaseCap ?? 0}
              selectedId={draft?.id ?? ""}
              query={query}
              onQuery={setQuery}
              onSelect={(design) => {
                if (guard()) adopt(design);
              }}
              onNew={() => {
                if (guard()) setPicking(true);
              }}
              onCopy={() => void copy()}
              onDelete={() => void remove()}
            />
            <PartList
              parts={parts}
              query={partQuery}
              showLocked={showLocked}
              fitsSlot={fitsSlot}
              armed={armed}
              searchRef={searchRef}
              onQuery={setPartQuery}
              onShowLocked={setShowLocked}
              onFitsSlot={setFitsSlot}
              onPick={choosePart}
              onFill={(part) => void fillFirst(part)}
              onDetails={(part) => {
                const text = `${part.name}. ${part.description}`;
                setDetails(text);
                setAnnounce(text);
              }}
              onPointerDown={(part, event) => startPointer({ kind: "part", partId: part.id, name: part.name, slotType: part.slotType }, event)}
            />
          </div>
          <section className="view" aria-label="Design">
            {draft && hull ? (
              <>
                <div className="view-top">
                  <PartIcon image={hull.image} size="tile" category={hull.category} />
                  <label>
                    Name
                    <input
                      aria-label="Design name"
                      value={draft.name}
                      disabled={locked}
                      onChange={(event) => {
                        commit({ ...draft, name: event.target.value }, naming.current);
                        naming.current = true;
                      }}
                      onBlur={() => {
                        naming.current = false;
                      }}
                    />
                  </label>
                  <button type="button" onClick={() => void save()} disabled={busy || locked || messages.some((message) => message.level === "error")}>{locked ? "Locked" : "Save"}</button>
                  <button type="button" onClick={cancel} disabled={busy}>Cancel</button>
                </div>
                <div className="view-body">
                  <div className="schematic-column">
                    <HullSchematic
                      hull={hull}
                      slots={draft.slots}
                      parts={catalog}
                      spec={spec}
                      theme={theme}
                      selected={selectedSlot}
                      armed={armed}
                      drag={drag?.active ? { slotType: drag.source.slotType, over: drag.over } : null}
                      onSelect={chooseSlot}
                      onPlace={(index, mode) => {
                        if (!armed) return;
                        void place(index, armed, mode);
                      }}
                      onQuantity={changeQuantity}
                      onRemove={removeAt}
                      onSlotPointerDown={(index, event) => {
                        const fitted = filled(draft.slots, index);
                        const part = catalog.find((item) => item.id === fitted?.partId);
                        if (!fitted?.partId || !part) return;
                        startPointer({ kind: "slot", index, partId: fitted.partId, name: part.name, slotType: part.slotType }, event);
                      }}
                      onContext={(index, x, y) => {
                        setSelectedSlot(index);
                        setMenu({ index, x, y });
                      }}
                    />
                    {kind === "starbase" ? (
                      <label className="upgrade-from">
                        Upgrade from
                        <select aria-label="Upgrade from" value={upgradeFrom} onChange={(event) => setUpgradeFrom(event.target.value)}>
                          <option value="">Choose a starbase</option>
                          {designs.filter((item) => item.id !== draft.id).map((item) => (
                            <option key={item.id} value={item.id}>{item.name}</option>
                          ))}
                        </select>
                      </label>
                    ) : null}
                    {upgradeText ? <p className="details">{upgradeText}</p> : null}
                    {details ? <p className="details">{details}</p> : null}
                    <ul className="messages">
                      {messages.map((message, index) => (
                        <li key={`${message.code}-${index}`} className={message.level}>{message.level === "error" ? "Error" : "Warning"}: {message.message}</li>
                      ))}
                    </ul>
                  </div>
                  <StatsPanel spec={spec} ghost={ghost} advice={spec?.isStarbase ? null : advice} />
                </div>
              </>
            ) : <p>Choose a design or a hull.</p>}
          </section>
        </div>
        )}
        {picking ? <HullPicker hulls={hulls} kind={kind} onPick={startFrom} onClose={() => setPicking(false)} /> : null}
        {drag?.active ? (
          <div className="drag-ghost" data-drag-ghost="true" style={{ left: drag.x + 12, top: drag.y + 12 }}>
            <span>{drag.source.name}</span>
            <span className="ghost-badge">{modeLabel(drag.mode)}</span>
          </div>
        ) : null}
        {menu ? (
          <div className="context-menu" style={{ left: menu.x, top: menu.y }} role="menu">
            <button type="button" disabled={!menuPart} onClick={() => { if (menuPart) void place(menu.index, menuPart.id, "fill"); setMenu(null); }}>Fill</button>
            <button type="button" disabled={!menuPart} onClick={() => { removeAt(menu.index, "fill"); setMenu(null); }}>Remove all</button>
            <button
              type="button"
              disabled={!menuPart}
              onClick={() => {
                if (!menuPart) return;
                const text = `${menuPart.name}. Re ${menuPart.discounted.resources}, mass ${menuPart.mass}.`;
                setDetails(text);
                setAnnounce(text);
                setMenu(null);
              }}
            >
              Part details
            </button>
          </div>
        ) : null}
        {help ? (
          <div className="help" role="dialog" aria-label="Designer help">
            <h2>Keyboard</h2>
            <p>Arrows move across the hull. Enter fills the armed part, Space adds one, Shift+Space adds four. Delete clears a slot. Type a number to set the quantity. Ctrl+Z undoes, Ctrl+Shift+Z or Ctrl+Y redoes, Ctrl+S saves. Slash focuses the part search. Esc cancels an armed part.</p>
            <button type="button" onClick={() => setHelp(false)}>Close</button>
          </div>
        ) : null}
        <div className="sr-only" aria-live="polite">{announce}</div>
      </div>
    </div>
  );
}

function previewOf(design: ShipDesign, hull: HullCard, session: DragSession): ShipDesign | null {
  if (session.over === null) {
    if (session.source.kind !== "slot") return null;
    return { ...design, slots: removeFromSlot(design.slots, session.source.index, session.mode) };
  }
  const dest = hull.slots[session.over];
  if (!dest || !slotAcceptsType(dest.type, session.source.slotType)) return null;
  if (session.source.kind === "part") {
    return { ...design, slots: dropOntoSlot(design.slots, session.over, session.source.partId, dest.count, session.mode) };
  }
  const source = hull.slots[session.source.index];
  if (!source || session.source.index === session.over) return null;
  return { ...design, slots: moveStack(design.slots, session.source.index, session.over, source.count, dest.count) };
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

function messageOf(reason: unknown): string {
  if (reason instanceof ApiError) return reason.message;
  return reason instanceof Error ? reason.message : "The designer could not load.";
}
