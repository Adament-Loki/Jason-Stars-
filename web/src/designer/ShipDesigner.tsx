import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import type { DesignMessage, DesignSpec, DesignerSession, EngineAdvice, DesignSummary, ShipDesign } from "@jason-stars/contracts";
import { ApiError } from "../api";
import { PartIcon } from "../research/icon";
import { copyDesign, createDesign, deleteDesign, fetchDesigns, fetchHulls, fetchParts, fetchSession, previewDesign, updateDesign, upgradeQuote, type HullCard, type PartCard } from "./api";
import { DesignList } from "./DesignList";
import { DesignerToolbar } from "./DesignerToolbar";
import { ConfirmDialog } from "./Dialog";
import { HelpSheet } from "./HelpSheet";
import { clampLeft, clampStats, readLayout, writeLayout, type DesignerLayout } from "./designerLayout";
import {
  designSignature,
  dragOffMode,
  dropOntoSlot,
  isEngineSlot,
  filled,
  firstOpenSlot,
  freeName,
  moveStack,
  placementAmount,
  placementBadge,
  pushHistory,
  withSlot,
  redoHistory,
  removeFromSlot,
  resetHistory,
  slotAcceptsType,
  spatialNeighbor,
  undoHistory,
  type History,
  type QuantityMode,
} from "./edits";
import { HullPicker } from "./HullPicker";
import { HullSchematic } from "./HullSchematic";
import { PartList } from "./PartList";
import { StatsPanel } from "./StatsPanel";
import { beginDrag, cancelDrag, takeSwallowedClick, type DragSession } from "./useDrag";
import { HullBuilder } from "./HullBuilder";
import "./designer.css";

export function ShipDesigner(props: { host?: "empire" | "standalone"; gameId?: string; onClose: () => void }) {
  const host = props.host ?? "empire";
  const base = props.gameId
    ? `/api/games/${encodeURIComponent(props.gameId)}/designs`
    : host === "empire" ? "/api/empire/designs" : "/api/designs";
  const [kind, setKind] = useState<"ship" | "starbase">("ship");
  const [designs, setDesigns] = useState<DesignSummary[]>([]);
  const [layout, setLayout] = useState<DesignerLayout>(() => readLayout());
  const [statusOpen, setStatusOpen] = useState(false);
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
  const [notice, setNotice] = useState<{ text: string; level: "ok" | "error" } | null>(null);
  const [confirm, setConfirm] = useState<{ label: string; message: string; confirmLabel: string; resolve: (ok: boolean) => void } | null>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState<DragSession | null>(null);
  const [grab, setGrab] = useState<{ partId: string; name: string; slotType: string | null; over: number } | null>(null);
  const [announce, setAnnounce] = useState("");
  const [help, setHelp] = useState(false);
  const [details, setDetails] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ index: number; x: number; y: number; moveOpen: boolean } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuPos, setMenuPos] = useState({ left: 0, top: 0 });
  const [upgradeFrom, setUpgradeFrom] = useState("");
  const [upgradeText, setUpgradeText] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const dragPane = useRef<"left" | "stats" | null>(null);
  const naming = useRef(false);
  const historyRef = useRef(history);
  historyRef.current = history;

  const draft = history?.present ?? null;
  const hull = hulls.find((item) => item.id === draft?.hullId) ?? null;
  const locked = designs.find((design) => design.id === draft?.id)?.locked === true;

  useEffect(() => {
    writeLayout(layout);
  }, [layout]);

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
      if (!cancelled) setNotice({ text: messageOf(reason), level: "error" });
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
          if (!cancelled) setNotice({ text: messageOf(reason), level: "error" });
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
        if (!cancelled) setNotice({ text: messageOf(reason), level: "error" });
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
    setNotice(null);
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

  function askConfirm(label: string, message: string, confirmLabel: string): Promise<boolean> {
    return new Promise((resolve) => {
      setConfirm({ label, message, confirmLabel, resolve });
    });
  }

  function closeConfirm(ok: boolean) {
    confirm?.resolve(ok);
    setConfirm(null);
  }

  async function guard(): Promise<boolean> {
    if (!draft || designSignature(draft) === baseline) return true;
    return askConfirm("Discard changes", "Discard unsaved changes?", "Discard");
  }

  function focusSlot(index: number) {
    document.querySelector<HTMLElement>(`[data-slot-index="${index}"]`)?.focus();
  }

  function chooseSlot(index: number) {
    setSelectedSlot(index);
    setMenu(null);
  }

  function clickSlot(index: number, click: { shiftKey: boolean; ctrlKey: boolean }) {
    if (takeSwallowedClick()) return;
    setSelectedSlot(index);
    setMenu(null);
    if (!draft || !hull || locked) return;
    const slot = hull.slots[index];
    if (!slot) return;
    if (armed) {
      void place(index, armed, click.shiftKey, click.ctrlKey);
      return;
    }
    const fitted = filled(draft.slots, index);
    if (!fitted?.partId) return;
    if (click.ctrlKey) {
      removeAt(index, "fill");
      return;
    }
    if (click.shiftKey) void place(index, fitted.partId, false, true);
  }

  function choosePart(part: PartCard, modifiers?: { shiftKey: boolean; ctrlKey: boolean }) {
    if (!draft || !hull || !part.available || locked) return;
    if (selectedSlot !== null) {
      const slot = hull.slots[selectedSlot];
      if (!slot) return;
      void place(selectedSlot, part.id, modifiers?.shiftKey ?? false, modifiers?.ctrlKey ?? false);
      setArmed(null);
      return;
    }
    setArmed((current) => (current === part.id ? null : part.id));
    setAnnounce(part.id === armed ? "Disarmed" : `${part.name} armed`);
  }

  async function place(index: number, partId: string, shift: boolean, ctrl: boolean) {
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
    const slots = dropOntoSlot(latest.slots, index, partId, slot.count, shift, ctrl, slot.type);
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
    await place(index, part.id, false, false);
  }

  async function finishDrag(session: DragSession) {
    const current = historyRef.current?.present;
    if (!current || !hull || locked) return;
    if (session.source.kind === "slot" && session.over === null) {
      const sourceSlot = hull.slots[session.source.index];
      const mode = dragOffMode(sourceSlot?.type ?? "", session.shift, session.ctrl);
      const slots = removeFromSlot(current.slots, session.source.index, mode);
      commit({ ...current, slots });
      setAnnounce(mode === "fill" ? `Removed ${session.source.name}` : `Removed from ${session.source.name}`);
      return;
    }
    if (session.over === null) return;
    const dest = hull.slots[session.over];
    if (!dest || !slotAcceptsType(dest.type, session.source.slotType)) {
      setAnnounce(`${session.source.name} does not fit that slot`);
      return;
    }
    if (session.source.kind === "part") {
      await place(session.over, session.source.partId, session.shift, session.ctrl);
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
    setNotice(null);
    try {
      const exists = designs.some((design) => design.id === current.id);
      const saved = exists ? await updateDesign(current, base) : await createDesign({ ...current, id: "" }, base);
      const next = await fetchDesigns(kind, base);
      setDesigns(next);
      adopt(saved);
      setNotice({ text: `Saved ${saved.name}`, level: "ok" });
      setAnnounce(`Saved ${saved.name}`);
    } catch (reason) {
      const text = messageOf(reason);
      setNotice({ text, level: "error" });
      setAnnounce(text);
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
    if (!draft?.id || !(await guard())) return;
    setBusy(true);
    try {
      const saved = await copyDesign(draft.id, base);
      setDesigns(await fetchDesigns(kind, base));
      adopt(saved);
    } catch (reason) {
      setNotice({ text: messageOf(reason), level: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!draft?.id) return;
    const summary = designs.find((design) => design.id === draft.id);
    const ships = summary?.existing ?? 0;
    const text = ships > 0 ? `Delete ${draft.name}? This destroys ${ships} ships and recovers no minerals.` : `Delete ${draft.name}?`;
    if (!(await askConfirm("Delete design", text, "Delete"))) return;
    setBusy(true);
    try {
      await deleteDesign(draft.id, ships > 0, base);
      const next = await fetchDesigns(kind, base);
      setDesigns(next);
      if (next[0]) adopt(next[0]);
      else setHistory(null);
    } catch (reason) {
      setNotice({ text: messageOf(reason), level: "error" });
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

  async function openPicker() {
    try {
      setHulls(await fetchHulls(base));
    } catch {
      setNotice({ text: "Hull list could not be refreshed.", level: "error" });
    }
    setPicking(true);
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
      if (drag?.active) {
        cancelDrag();
        setDrag(null);
        return;
      }
      if (grab) {
        setGrab(null);
        setAnnounce("Cancelled the grab");
        return;
      }
      setArmed(null);
      setSelectedSlot(null);
      setHelp(false);
      setMenu(null);
      setDetails(null);
      setPicking(false);
      return;
    }
    if (grab && hull && draft) {
      if (event.key === "ArrowLeft" || event.key === "ArrowRight" || event.key === "ArrowUp" || event.key === "ArrowDown") {
        event.preventDefault();
        const direction = event.key === "ArrowLeft" ? "left" : event.key === "ArrowRight" ? "right" : event.key === "ArrowUp" ? "up" : "down";
        const positions = hull.layout?.slotPositions ?? hull.slots.map((_, index) => ({ x: index, y: 0 }));
        const next = nextCompatible(hull, grab.slotType, positions, grab.over, direction);
        setGrab({ ...grab, over: next });
        setSelectedSlot(next);
        setAnnounce(grabAnnouncement(hull, draft.slots, grab, next, event.shiftKey, event.ctrlKey || event.metaKey));
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        void place(grab.over, grab.partId, event.shiftKey, event.ctrlKey || event.metaKey);
        setGrab(null);
        return;
      }
    }
    if (typing) return;
    if ((event.key === "g" || event.key === "G") && hull) {
      const host = event.target instanceof HTMLElement ? event.target.closest("[data-part-id]") : null;
      const partId = host instanceof HTMLElement ? host.dataset.partId : null;
      const part = parts.find((item) => item.id === partId) ?? catalog.find((item) => item.id === partId);
      if (!part?.available) return;
      const positions = hull.layout?.slotPositions ?? hull.slots.map((_, index) => ({ x: index, y: 0 }));
      const over = firstCompatible(hull, part.slotType, positions);
      if (over === null) {
        setAnnounce(`${part.name} has no compatible slot`);
        return;
      }
      event.preventDefault();
      setGrab({ partId: part.id, name: part.name, slotType: part.slotType, over });
      setSelectedSlot(over);
      setAnnounce(grabAnnouncement(hull, draft?.slots ?? [], { partId: part.id, name: part.name }, over, false, false));
      return;
    }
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

  useLayoutEffect(() => {
    if (!menu || !menuRef.current) return;
    const box = menuRef.current.getBoundingClientRect();
    const left = Math.min(Math.max(4, menu.x), Math.max(4, window.innerWidth - box.width - 4));
    const top = Math.min(Math.max(4, menu.y), Math.max(4, window.innerHeight - box.height - 4));
    setMenuPos((current) => (current.left === left && current.top === top ? current : { left, top }));
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const close = (event: Event) => {
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return;
      setMenu(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu(null);
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [menu]);
  const errorCount = messages.filter((message) => message.level === "error").length;
  const warningCount = messages.filter((message) => message.level === "warning").length;
  const leftWidth = layout.leftCollapsed ? 40 : layout.left;
  const statsWidth = layout.statsCollapsed ? 40 : layout.stats;

  function startSplit(which: "left" | "stats", event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault();
    const startX = event.clientX;
    const start = which === "left" ? layout.left : layout.stats;
    dragPane.current = which;
    function move(next: PointerEvent) {
      const delta = next.clientX - startX;
      setLayout((current) => which === "left"
        ? { ...current, left: clampLeft(start + delta), leftCollapsed: false }
        : { ...current, stats: clampStats(start - delta), statsCollapsed: false });
    }
    function up() {
      dragPane.current = null;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  return (
    <div className="designer" data-host={host} data-ship-cap={session?.shipCap ?? ""} data-starbase-cap={session?.starbaseCap ?? ""} tabIndex={-1} onKeyDown={onKey}>
      <div className="designer-frame">
        <DesignerToolbar
          kind={kind}
          host={host}
          hullBuilder={session?.hullBuilder === true}
          builder={mode === "builder"}
          previewAs={previewAs}
          name={draft?.name ?? ""}
          nameDisabled={!draft || locked}
          saveDisabled={busy || locked || !draft || messages.some((message) => message.level === "error")}
          saveLabel={locked ? "Locked" : "Save"}
          cancelDisabled={busy || !draft}
          copyDisabled={busy || !draft?.id}
          deleteDisabled={busy || !draft?.id}
          onKind={(next) => { void guard().then((ok) => { if (ok) setKind(next); }); }}
          onName={(value) => {
            if (!draft) return;
            commit({ ...draft, name: value }, naming.current);
            naming.current = true;
          }}
          onNameBlur={() => { naming.current = false; }}
          onSave={() => void save()}
          onCancel={cancel}
          onCopy={() => void copy()}
          onDelete={() => void remove()}
          onNew={() => { void guard().then((ok) => { if (ok) void openPicker(); }); }}
          onPreviewAs={setPreviewAs}
          onToggleBuilder={() => setMode((current) => (current === "design" ? "builder" : "design"))}
          onHelp={() => setHelp(true)}
          onClose={props.onClose}
        />
        {session && props.gameId ? (
          <p className="designer-caps">
            {session.shipCap} ship designs, {session.starbaseCap} starbase designs
            {typeof (session as { nextConstructionUnlock?: number | null }).nextConstructionUnlock === "number"
              ? ` · next +2/+2 at Construction ${(session as { nextConstructionUnlock?: number }).nextConstructionUnlock}`
              : ""}
          </p>
        ) : null}
        {mode === "builder" && host === "standalone" ? <HullBuilder base={base} previewAs={previewAs} onOpenDesign={() => setMode("design")} /> : (
        <div
          className="designer-grid"
          style={{ gridTemplateColumns: `${leftWidth}px 6px minmax(0, 1fr) 6px ${statsWidth}px` }}
        >
          <div className={layout.leftCollapsed ? "designer-side collapsed" : "designer-side"}>
            {layout.leftCollapsed ? (
              <button type="button" className="pane-expand" onClick={() => setLayout((current) => ({ ...current, leftCollapsed: false }))}>Show palette</button>
            ) : (
              <>
                <DesignList
                  designs={designs}
                  limit={kind === "ship" ? session?.shipCap ?? 0 : session?.starbaseCap ?? 0}
                  selectedId={draft?.id ?? ""}
                  query={query}
                  hidden={layout.designsHidden}
                  onHidden={(hidden) => setLayout((current) => ({ ...current, designsHidden: hidden }))}
                  onQuery={setQuery}
                  onSelect={(design) => {
                    void guard().then((ok) => { if (ok) adopt(design); });
                  }}
                  onNew={() => {
                    void guard().then((ok) => { if (ok) void openPicker(); });
                  }}
                  onCopy={() => void copy()}
                  onDelete={() => void remove()}
                />
                <PartList
                  parts={parts}
                  query={partQuery}
                  showLocked={showLocked}
                  fitsSlot={fitsSlot}
                  selectedSlot={selectedSlot}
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
                  grabbing={grab !== null}
                  onPointerDown={(part, event) => startPointer({ kind: "part", partId: part.id, name: part.name, slotType: part.slotType }, event)}
                />
                <button type="button" className="pane-collapse" onClick={() => setLayout((current) => ({ ...current, leftCollapsed: true }))}>Collapse palette</button>
              </>
            )}
          </div>
          <div
            className="splitter"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize palette"
            aria-valuenow={leftWidth}
            tabIndex={0}
            onPointerDown={(event) => startSplit("left", event)}
            onDoubleClick={() => setLayout((current) => ({ ...current, leftCollapsed: !current.leftCollapsed }))}
            onKeyDown={(event) => {
              if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
              event.preventDefault();
              const step = event.key === "ArrowRight" ? 8 : -8;
              setLayout((current) => ({ ...current, left: clampLeft(current.left + step), leftCollapsed: false }));
            }}
          />
          <section className="view" aria-label="Design">
            {draft && hull ? (
              <>
                <div className="view-body">
                  <div className="schematic-column">
                    <div className="view-top">
                      <PartIcon image={hull.image} size="tile" category={hull.category} />
                      <span>{hull.name}</span>
                    </div>
                    <HullSchematic
                      hull={hull}
                      slots={draft.slots}
                      parts={catalog}
                      spec={spec}
                      selected={selectedSlot}
                      armed={armed}
                      drag={drag?.active ? { slotType: drag.source.slotType, over: drag.over, ghost: ghostCount(draft, hull, drag) } : grab ? { slotType: grab.slotType, over: grab.over, ghost: ghostCount(draft, hull, { source: { kind: "part", partId: grab.partId, name: grab.name, slotType: grab.slotType }, over: grab.over, shift: false, ctrl: false }) } : null}
                      onSelect={chooseSlot}
                      onSlotClick={clickSlot}
                      onPlace={(index, shift, ctrl) => {
                        if (!armed) return;
                        void place(index, armed, shift, ctrl);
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
                        setMenu({ index, x, y, moveOpen: false });
                        setMenuPos({ left: x, top: y });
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
                  </div>
                </div>
                <StatusBar
                  open={statusOpen}
                  errorCount={errorCount}
                  warningCount={warningCount}
                  messages={messages}
                  notice={notice}
                  onToggle={() => setStatusOpen((current) => !current)}
                />
              </>
            ) : (
              <>
                <p>Choose a design or a hull.</p>
                <StatusBar open={false} errorCount={0} warningCount={0} messages={[]} notice={notice} onToggle={() => undefined} />
              </>
            )}
          </section>
          <div
            className="splitter"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize stats"
            aria-valuenow={statsWidth}
            tabIndex={0}
            onPointerDown={(event) => startSplit("stats", event)}
            onDoubleClick={() => setLayout((current) => ({ ...current, statsCollapsed: !current.statsCollapsed }))}
            onKeyDown={(event) => {
              if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
              event.preventDefault();
              const step = event.key === "ArrowLeft" ? 8 : -8;
              setLayout((current) => ({ ...current, stats: clampStats(current.stats + step), statsCollapsed: false }));
            }}
          />
          <div className={layout.statsCollapsed ? "stats-pane collapsed" : "stats-pane"}>
            {layout.statsCollapsed ? (
              <button type="button" className="pane-expand" onClick={() => setLayout((current) => ({ ...current, statsCollapsed: false }))}>Show stats</button>
            ) : (
              <>
                <button type="button" className="pane-collapse" onClick={() => setLayout((current) => ({ ...current, statsCollapsed: true }))}>Collapse stats</button>
                <StatsPanel spec={spec} ghost={ghost} advice={spec?.isStarbase ? null : advice} />
              </>
            )}
          </div>
        </div>
        )}
        {picking ? <HullPicker hulls={hulls} kind={kind} onPick={startFrom} onClose={() => setPicking(false)} /> : null}
        {drag?.active ? (
          <div className="drag-ghost" data-drag-ghost="true" style={{ left: drag.x + 12, top: drag.y + 12 }}>
            <PartIcon image={catalog.find((item) => item.id === drag.source.partId)?.image} size="sm" />
            <span>{drag.source.name}</span>
            <span className="ghost-badge">{ghostBadge(hull, drag)}</span>
          </div>
        ) : null}
        {menu ? (
          <div ref={menuRef} className="context-menu" style={{ left: menuPos.left, top: menuPos.top }} role="menu">
            <button type="button" role="menuitem" disabled={!menuPart} onClick={() => { if (menuPart) void place(menu.index, menuPart.id, false, true); setMenu(null); focusSlot(menu.index); }}>Fill</button>
            <button type="button" role="menuitem" disabled={!menuPart} onClick={() => { document.getElementById("slot-quantity")?.focus(); setMenu(null); }}>Set quantity…</button>
            <button type="button" role="menuitem" disabled={!menuPart} onClick={() => {
              if (!menuPart || !hull) return;
              const slot = hull.slots[menu.index];
              if (slot && isEngineSlot(slot.type)) void place(menu.index, menuPart.id, false, true);
              else changeQuantity(menu.index, (filled(draft?.slots ?? [], menu.index)?.quantity ?? 0) + 1);
              setMenu(null);
              focusSlot(menu.index);
            }}>Add 1</button>
            <button type="button" role="menuitem" disabled={!menuPart} onClick={() => {
              const slot = hull?.slots[menu.index];
              removeAt(menu.index, slot && isEngineSlot(slot.type) ? "fill" : "one");
              setMenu(null);
              focusSlot(menu.index);
            }}>Remove 1</button>
            <button type="button" role="menuitem" disabled={!menuPart} onClick={() => { removeAt(menu.index, "fill"); setMenu(null); focusSlot(menu.index); }}>Remove all</button>
            <button
              type="button"
              role="menuitem"
              disabled={!menuPart}
              onClick={() => {
                if (!menuPart) return;
                const text = `${menuPart.name}. Re ${menuPart.discounted.resources}, mass ${menuPart.mass}.`;
                setDetails(text);
                setAnnounce(text);
                setMenu(null);
                focusSlot(menu.index);
              }}
            >
              Part details
            </button>
            <button type="button" role="menuitem" disabled={!menuPart} onClick={() => setMenu((current) => current ? { ...current, moveOpen: !current.moveOpen } : current)}>Move to…</button>
            {menu.moveOpen && menuPart && hull ? hull.slots.map((slot, index) => {
              if (index === menu.index || !slotAcceptsType(slot.type, menuPart.slotType)) return null;
              return (
                <button
                  key={index}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    const source = hull.slots[menu.index];
                    const current = historyRef.current?.present;
                    if (!source || !current) return;
                    commit({ ...current, slots: moveStack(current.slots, menu.index, index, source.count, slot.count) });
                    setSelectedSlot(index);
                    setMenu(null);
                    focusSlot(index);
                  }}
                >
                  {slot.type} slot {index + 1}
                </button>
              );
            }) : null}
          </div>
        ) : null}
        {help ? <HelpSheet onClose={() => setHelp(false)} /> : null}
        {confirm ? (
          <ConfirmDialog
            label={confirm.label}
            message={confirm.message}
            confirmLabel={confirm.confirmLabel}
            onConfirm={() => closeConfirm(true)}
            onCancel={() => closeConfirm(false)}
          />
        ) : null}
        <div className="sr-only" aria-live="polite">{announce}</div>
      </div>
    </div>
  );
}

function previewOf(design: ShipDesign, hull: HullCard, session: Pick<DragSession, "source" | "over" | "shift" | "ctrl">): ShipDesign | null {
  if (session.over === null) {
    if (session.source.kind !== "slot") return null;
    const source = hull.slots[session.source.index];
    return { ...design, slots: removeFromSlot(design.slots, session.source.index, dragOffMode(source?.type ?? "", session.shift, session.ctrl)) };
  }
  const dest = hull.slots[session.over];
  if (!dest || !slotAcceptsType(dest.type, session.source.slotType)) return null;
  if (session.source.kind === "part") {
    return { ...design, slots: dropOntoSlot(design.slots, session.over, session.source.partId, dest.count, session.shift, session.ctrl, dest.type) };
  }
  const source = hull.slots[session.source.index];
  if (!source || session.source.index === session.over) return null;
  return { ...design, slots: moveStack(design.slots, session.source.index, session.over, source.count, dest.count) };
}

function ghostBadge(hull: HullCard | null, session: DragSession): string {
  if (session.source.kind === "slot" && session.over === null) return "remove";
  if (!hull || session.over === null) return session.ctrl ? "fill" : session.shift ? "+4" : "+1";
  const slot = hull.slots[session.over];
  if (!slot) return "+1";
  return placementBadge(slot.type, slot.count, session.shift, session.ctrl);
}

function ghostCount(design: ShipDesign, hull: HullCard, session: Pick<DragSession, "source" | "over" | "shift" | "ctrl">): number | null {
  if (session.over === null || session.source.kind !== "part") return null;
  const slot = hull.slots[session.over];
  if (!slot || !slotAcceptsType(slot.type, session.source.slotType)) return null;
  const current = filled(design.slots, session.over);
  return placementAmount({
    slotType: slot.type,
    capacity: slot.count,
    current: current?.quantity ?? 0,
    samePart: current?.partId === session.source.partId,
    shift: session.shift,
    ctrl: session.ctrl,
  });
}

function firstCompatible(hull: HullCard, slotType: string | null, positions: { x: number; y: number }[]): number | null {
  const index = hull.slots.findIndex((slot) => slotAcceptsType(slot.type, slotType));
  return index >= 0 ? index : null;
}

function nextCompatible(
  hull: HullCard,
  slotType: string | null,
  positions: { x: number; y: number }[],
  current: number,
  direction: "left" | "right" | "up" | "down",
): number {
  let cursor = current;
  for (let step = 0; step < hull.slots.length; step += 1) {
    const next = spatialNeighbor(positions, cursor, direction);
    if (next === cursor) return current;
    cursor = next;
    if (slotAcceptsType(hull.slots[cursor]?.type ?? "", slotType)) return cursor;
  }
  return current;
}

function grabAnnouncement(
  hull: HullCard,
  slots: ShipDesign["slots"],
  grab: { partId: string; name: string },
  over: number,
  shift: boolean,
  ctrl: boolean,
): string {
  const slot = hull.slots[over];
  if (!slot) return grab.name;
  const current = filled(slots, over);
  const quantity = placementAmount({
    slotType: slot.type,
    capacity: slot.count,
    current: current?.quantity ?? 0,
    samePart: current?.partId === grab.partId,
    shift,
    ctrl,
  });
  const action = isEngineSlot(slot.type) || ctrl ? `drop fills ${quantity} of ${slot.count}` : `drop adds ${shift ? 4 : 1}: ${quantity} of ${slot.count}`;
  return `${grab.name} over ${slot.type} slot ${over + 1}, ${action}`;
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

function StatusBar(props: {
  open: boolean;
  errorCount: number;
  warningCount: number;
  messages: DesignMessage[];
  notice: { text: string; level: "ok" | "error" } | null;
  onToggle: () => void;
}) {
  return (
    <div className={props.open ? "status-bar open" : "status-bar"}>
      <div className="status-line">
        <button type="button" className="status-toggle" aria-expanded={props.open} onClick={props.onToggle}>
          {props.errorCount === 0 && props.warningCount === 0 ? "No problems" : `${props.errorCount} error${props.errorCount === 1 ? "" : "s"}, ${props.warningCount} warning${props.warningCount === 1 ? "" : "s"}`}
        </button>
        {props.notice ? (
          <span className={props.notice.level === "error" ? "status-notice error" : "status-notice"} role={props.notice.level === "error" ? "alert" : "status"}>
            {props.notice.text}
          </span>
        ) : null}
      </div>
      <ul className="messages">
        {props.messages.map((message, index) => (
          <li key={`${message.code}-${index}`} className={message.level}>{message.level === "error" ? "Error" : "Warning"}: {message.message}</li>
        ))}
      </ul>
    </div>
  );
}

function messageOf(reason: unknown): string {
  if (reason instanceof ApiError) return reason.message;
  return reason instanceof Error ? reason.message : "The designer could not load.";
}
