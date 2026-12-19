import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import type { HullPack, TechLevels } from "@jason-stars/contracts";
import { validateHullDocument } from "@jason-stars/engine/design/client";
import { createPack, deletePack, fetchPacks, importPack, renamePack, saveArt, saveHull } from "./api";
import { cropSquare } from "./crop";
import { alignMove, cellToLayer, clampZoom, pointerToCell, resizeBox, snapCell } from "./builderCanvas";
import { pushHistory, redoHistory, resetHistory, undoHistory, type History } from "./edits";
import { SLOT_TYPES, slotPaint } from "./slotStyle";

const FIELDS = ["energy", "weapons", "propulsion", "construction", "electronics", "biotechnology", "miniaturization", "planetary"] as const;
const PRTS = ["HE", "AR", "JoAT", "IL", "WM"];
const LRTS = ["IFE", "TT", "ARM", "ISB", "GR"];
const SLOT_NAMES = SLOT_TYPES.filter((type) => type !== "Cargo" && type !== "SpaceDock");
const AREAS = ["Cargo", "SpaceDock"] as const;
const SIZE_CLASSES = ["small", "medium", "cruiser", "large", "capital"] as const;
const SIZE_RANKS: Record<(typeof SIZE_CLASSES)[number], number> = { small: 1, medium: 2, cruiser: 3, large: 4, capital: 5 };
const TABS = ["Hull", "Slot", "Requirements", "Advanced"] as const;

type Tab = (typeof TABS)[number];
type SlotDraft = { type: string; count: number; required: boolean; x: number; y: number };

type HullDraft = {
  id: string;
  name: string;
  saved: boolean;
  category: "ShipHull" | "StarbaseHull";
  sizeClass: string;
  sizeRank: number;
  mass: number;
  armor: number;
  cargo: number;
  fuel: number;
  resources: number;
  ironium: number;
  boranium: number;
  germanium: number;
  slots: SlotDraft[];
  cargoBox: { x: number; y: number; w: number; h: number } | null;
  dock: { x: number; y: number; w: number; h: number; round: boolean } | null;
  techLevel: TechLevels;
  requiresPRT: string[];
  requiresLRT: string[];
  image: string | null;
};

export function HullBuilder(props: { base: string; previewAs: boolean; onOpenDesign: () => void }) {
  const [packs, setPacks] = useState<HullPack[]>([]);
  const [packId, setPackId] = useState("");
  const [packName, setPackName] = useState("");
  const [history, setHistory] = useState<History<HullDraft>>(() => resetHistory(blank("Courier")));
  const [selected, setSelected] = useState<number | null>(null);
  const [selectedSlots, setSelectedSlots] = useState<number[]>([]);
  const [selectedArea, setSelectedArea] = useState<"cargo" | "dock" | null>(null);
  const [armedType, setArmedType] = useState<string | null>(null);
  const [paint, setPaint] = useState(false);
  const [preview, setPreview] = useState<{ type: string; x: number; y: number } | null>(null);
  const [guides, setGuides] = useState<{ x: number | null; y: number | null }>({ x: null, y: null });
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [tab, setTab] = useState<Tab>("Hull");
  const [problems, setProblems] = useState<string[]>([]);
  const [statusOpen, setStatusOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [attested, setAttested] = useState(false);
  const [jsonText, setJsonText] = useState("");
  const [requirementsText, setRequirementsText] = useState("");
  const [packMenu, setPackMenu] = useState(false);
  const canvas = useRef<HTMLDivElement>(null);
  const packFile = useRef<HTMLInputElement>(null);
  const packMenuRef = useRef<HTMLDivElement>(null);
  const draft = history.present;
  const live = useRef({ draft, pan, zoom, selectedSlots, armedType, paint, spaceHeld });
  live.current = { draft, pan, zoom, selectedSlots, armedType, paint, spaceHeld };
  const document = useMemo(() => toDocument(draft), [draft]);
  const pack = packs.find((item) => item.id === packId) ?? null;

  useEffect(() => {
    void fetchPacks(props.base).then(setPacks).catch(() => setPacks([]));
  }, [props.base]);

  useEffect(() => {
    setJsonText(JSON.stringify(document, null, 2));
    setRequirementsText(JSON.stringify({ techLevel: draft.techLevel, requiresPRT: draft.requiresPRT, requiresLRT: draft.requiresLRT }, null, 2));
    const checked = validateHullDocument(document, SLOT_NAMES);
    setProblems(checked.ok ? [] : checked.problems);
  }, [document, draft]);

  useEffect(() => {
    if (!packMenu) return;
    function close(event: MouseEvent) {
      if (packMenuRef.current && !packMenuRef.current.contains(event.target as Node)) setPackMenu(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setPackMenu(false);
    }
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [packMenu]);

  useEffect(() => {
    function onWindowKey(event: KeyboardEvent) {
      if (event.code === "Space" && !(event.target instanceof HTMLInputElement) && !(event.target instanceof HTMLTextAreaElement)) {
        if (event.type === "keydown") setSpaceHeld(true);
        if (event.type === "keyup") setSpaceHeld(false);
      }
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      event.preventDefault();
      event.stopPropagation();
      setHistory((current) => (key === "y" || event.shiftKey ? redoHistory(current) : undoHistory(current)));
    }
    function onWindowUp(event: KeyboardEvent) {
      if (event.code === "Space") setSpaceHeld(false);
    }
    window.addEventListener("keydown", onWindowKey, true);
    window.addEventListener("keyup", onWindowUp, true);
    return () => {
      window.removeEventListener("keydown", onWindowKey, true);
      window.removeEventListener("keyup", onWindowUp, true);
    };
  }, []);

  useEffect(() => {
    const host = canvas.current;
    if (!host) return;
    function onWheel(event: globalThis.WheelEvent) {
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) {
        setZoom((current) => clampZoom(current + (event.deltaY < 0 ? 0.25 : -0.25)));
        return;
      }
      setPan((current) => ({ x: current.x - event.deltaX, y: current.y - event.deltaY }));
    }
    host.addEventListener("wheel", onWheel, { passive: false });
    return () => host.removeEventListener("wheel", onWheel);
  }, []);

  async function refresh(nextId?: string) {
    const next = await fetchPacks(props.base);
    setPacks(next);
    if (nextId) setPackId(nextId);
  }

  function commit(next: HullDraft, coalesce = false) {
    setHistory((current) => pushHistory(current, next, sameDraft, coalesce));
  }

  function replace(next: HullDraft) {
    setHistory(resetHistory(next));
    setSelected(null);
    setSelectedSlots([]);
    setSelectedArea(null);
  }

  function cellAt(clientX: number, clientY: number) {
    const host = canvas.current;
    if (!host) return null;
    const rect = host.getBoundingClientRect();
    return pointerToCell(clientX, clientY, rect, live.current.pan, live.current.zoom);
  }

  function placeType(type: string, x: number, y: number) {
    setHistory((current) => {
      const present = current.present;
      const nextDraft = type === "Cargo"
        ? { ...present, cargoBox: { x, y, w: 2, h: 1 } }
        : type === "SpaceDock"
          ? { ...present, dock: { x, y, w: 1, h: 1, round: true } }
          : { ...present, slots: [...present.slots, { type, count: 1, required: type === "Engine", x, y }] };
      return pushHistory(current, nextDraft, sameDraft, false);
    });
    if (type !== "Cargo" && type !== "SpaceDock") {
      setSelected(live.current.draft.slots.length);
      setSelectedSlots([live.current.draft.slots.length]);
      setSelectedArea(null);
      setTab("Slot");
    } else {
      setSelected(null);
      setSelectedSlots([]);
      setSelectedArea(type === "Cargo" ? "cargo" : "dock");
    }
  }

  function paintSlots(type: string, indexes: number[]) {
    if (indexes.length === 0 || type === "Cargo" || type === "SpaceDock") return;
    commit({
      ...live.current.draft,
      slots: live.current.draft.slots.map((slot, index) => indexes.includes(index) ? { ...slot, type } : slot),
    });
  }

  function slotAt(clientX: number, clientY: number): number | null {
    const host = canvas.current;
    if (!host) return null;
    const node = window.document.elementFromPoint(clientX, clientY);
    const tile = node instanceof Element ? node.closest("[data-builder-slot]") : null;
    if (!tile || !host.contains(tile)) return null;
    const index = Number(tile.getAttribute("data-builder-slot"));
    return Number.isInteger(index) ? index : null;
  }

  function dropAt(type: string, event: ReactPointerEvent<HTMLButtonElement>) {
    const host = canvas.current;
    if (!host) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setArmedType(type);
    const start = { x: event.clientX, y: event.clientY };
    let moved = false;
    const move = (next: PointerEvent) => {
      if (Math.hypot(next.clientX - start.x, next.clientY - start.y) < 4) return;
      moved = true;
      const cell = cellAt(next.clientX, next.clientY);
      const rect = host.getBoundingClientRect();
      const inside = next.clientX >= rect.left && next.clientX <= rect.right && next.clientY >= rect.top && next.clientY <= rect.bottom;
      setPreview(inside && cell ? { type, x: cell.x, y: cell.y } : null);
    };
    const up = (next: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setPreview(null);
      const rect = host.getBoundingClientRect();
      if (next.clientX < rect.left || next.clientX > rect.right || next.clientY < rect.top || next.clientY > rect.bottom) return;
      const painting = live.current.paint || next.altKey;
      const hit = slotAt(next.clientX, next.clientY);
      if (painting && hit !== null) {
        paintSlots(type, [hit]);
        return;
      }
      if (!moved && hit !== null) return;
      const cell = cellAt(next.clientX, next.clientY);
      if (!cell) return;
      placeType(type, cell.x, cell.y);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function placeArmedAtCentre() {
    const host = canvas.current;
    const type = live.current.armedType;
    if (!host || !type) return;
    const rect = host.getBoundingClientRect();
    const cell = pointerToCell(rect.left + rect.width / 2, rect.top + rect.height / 2, rect, live.current.pan, live.current.zoom);
    placeType(type, cell.x, cell.y);
  }

  function onKey(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) return;
    if (event.key === "Enter" && live.current.armedType) {
      event.preventDefault();
      placeArmedAtCentre();
      return;
    }
    const moving = live.current.selectedSlots;
    if (moving.length === 0 && selectedArea === null) return;
    const step = event.shiftKey ? 1 : 0.25;
    const delta = event.key === "ArrowLeft" ? [-step, 0] : event.key === "ArrowRight" ? [step, 0] : event.key === "ArrowUp" ? [0, -step] : event.key === "ArrowDown" ? [0, step] : null;
    if (delta) {
      event.preventDefault();
      const dx = delta[0] ?? 0;
      const dy = delta[1] ?? 0;
      if (moving.length > 0) {
        commit({
          ...draft,
          slots: draft.slots.map((slot, index) => moving.includes(index) ? { ...slot, x: snapCell(slot.x + dx), y: snapCell(slot.y + dy) } : slot),
        });
      } else if (selectedArea === "cargo" && draft.cargoBox) {
        commit({ ...draft, cargoBox: { ...draft.cargoBox, x: snapCell(draft.cargoBox.x + dx), y: snapCell(draft.cargoBox.y + dy) } });
      } else if (selectedArea === "dock" && draft.dock) {
        commit({ ...draft, dock: { ...draft.dock, x: snapCell(draft.dock.x + dx), y: snapCell(draft.dock.y + dy) } });
      }
    }
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      if (moving.length > 0) {
        commit({ ...draft, slots: draft.slots.filter((_, index) => !moving.includes(index)) });
        setSelected(null);
        setSelectedSlots([]);
      } else if (selectedArea === "cargo") {
        commit({ ...draft, cargoBox: null });
        setSelectedArea(null);
      } else if (selectedArea === "dock") {
        commit({ ...draft, dock: null });
        setSelectedArea(null);
      }
    }
  }

  function applyJson(text: string) {
    setJsonText(text);
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      parsed.origin = "custom";
      if (draft.saved) parsed.id = draft.id;
      const next = fromDocument(parsed, draft);
      if (next) {
        commit(next);
        setJsonText(JSON.stringify(toDocument(next), null, 2));
      }
    } catch {
      setProblems(["Hull JSON is not valid."]);
    }
  }

  function applyRequirements(text: string) {
    setRequirementsText(text);
    try {
      const parsed = JSON.parse(text) as { techLevel?: Partial<TechLevels>; requiresPRT?: string[]; requiresLRT?: string[] };
      const next = {
        ...draft,
        techLevel: { ...draft.techLevel, ...parsed.techLevel },
        requiresPRT: Array.isArray(parsed.requiresPRT) ? parsed.requiresPRT.filter((item) => PRTS.includes(item)) : draft.requiresPRT,
        requiresLRT: Array.isArray(parsed.requiresLRT) ? parsed.requiresLRT.filter((item) => LRTS.includes(item)) : draft.requiresLRT,
      };
      commit(next);
      setRequirementsText(JSON.stringify({ techLevel: next.techLevel, requiresPRT: next.requiresPRT, requiresLRT: next.requiresLRT }, null, 2));
    } catch {
      setProblems(["Requirements JSON is not valid."]);
    }
  }

  async function upload(file: File) {
    if (!attested || !packId) {
      setProblems(["Attest the art and choose a pack before uploading."]);
      return;
    }
    try {
      const files = await Promise.all([64, 128, 512].map(async (size) => ({ size, ...(await cropSquare(file, size)) })));
      const image = await saveArt(props.base, packId, draft.id, { attested: true, files });
      commit({ ...draft, image });
    } catch (error) {
      setProblems([error instanceof Error ? error.message : "Art upload failed."]);
    }
  }

  function loadHull(id: string) {
    const hull = pack?.hulls.find((item) => item.id === id);
    if (!hull || !hull.document || typeof hull.document !== "object") return;
    replace(draftFromDocument(hull.document as Record<string, unknown>, hull.id, hull.name));
  }

  function chooseSlot(index: number, shiftKey = false) {
    setSelectedArea(null);
    setSelected(index);
    setSelectedSlots((current) => {
      if (!shiftKey) return [index];
      return current.includes(index) ? current.filter((item) => item !== index) : [...current, index];
    });
    setTab("Slot");
  }

  function startSlotDrag(index: number, event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    event.stopPropagation();
    const painting = live.current.paint || event.altKey;
    if (painting && live.current.armedType) {
      paintSlots(live.current.armedType, live.current.selectedSlots.includes(index) ? live.current.selectedSlots : [index]);
      return;
    }
    chooseSlot(index, event.shiftKey);
    const origin = cellAt(event.clientX, event.clientY);
    if (!origin) return;
    const moving = event.shiftKey
      ? (live.current.selectedSlots.includes(index) ? live.current.selectedSlots : [...live.current.selectedSlots, index])
      : [index];
    const startSlots = live.current.draft.slots.map((slot) => ({ ...slot }));
    const move = (next: PointerEvent) => {
      const cell = cellAt(next.clientX, next.clientY);
      if (!cell) return;
      const dx = cell.x - origin.x;
      const dy = cell.y - origin.y;
      const neighbours = startSlots.filter((_, slotIndex) => !moving.includes(slotIndex)).map((slot) => ({ x: slot.x, y: slot.y }));
      const lead = startSlots[index];
      if (!lead) return;
      const aligned = alignMove({ x: snapCell(lead.x + dx), y: snapCell(lead.y + dy) }, neighbours);
      const adjX = aligned.point.x - lead.x;
      const adjY = aligned.point.y - lead.y;
      setGuides({ x: aligned.guideX, y: aligned.guideY });
      setHistory((current) => ({
        ...current,
        present: {
          ...current.present,
          slots: current.present.slots.map((slot, slotIndex) => moving.includes(slotIndex) && startSlots[slotIndex]
            ? { ...slot, x: snapCell(startSlots[slotIndex]!.x + adjX), y: snapCell(startSlots[slotIndex]!.y + adjY) }
            : slot),
        },
      }));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setGuides({ x: null, y: null });
      setHistory((current) => {
        const before = { ...current.present, slots: startSlots };
        if (sameDraft(before, current.present)) return current;
        return pushHistory({ ...current, present: before }, current.present, sameDraft, false);
      });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function startAreaDrag(area: "cargo" | "dock", event: ReactPointerEvent<HTMLElement>, resize: boolean) {
    if (event.button !== 0) return;
    event.stopPropagation();
    setSelected(null);
    setSelectedSlots([]);
    setSelectedArea(area);
    const box = area === "cargo" ? live.current.draft.cargoBox : live.current.draft.dock;
    const origin = cellAt(event.clientX, event.clientY);
    if (!box || !origin) return;
    const start = { ...box };
    const move = (next: PointerEvent) => {
      const cell = cellAt(next.clientX, next.clientY);
      if (!cell) return;
      setHistory((current) => {
        const present = current.present;
        if (resize) {
          const nextBox = resizeBox(start, start.w + (cell.x - origin.x), start.h + (cell.y - origin.y));
          return area === "cargo"
            ? { ...current, present: { ...present, cargoBox: nextBox } }
            : { ...current, present: { ...present, dock: present.dock ? { ...nextBox, round: present.dock.round } : null } };
        }
        const moved = { ...start, x: snapCell(start.x + (cell.x - origin.x)), y: snapCell(start.y + (cell.y - origin.y)) };
        return area === "cargo"
          ? { ...current, present: { ...present, cargoBox: moved } }
          : { ...current, present: { ...present, dock: present.dock ? { ...moved, round: present.dock.round } : null } };
      });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setHistory((current) => {
        const before = area === "cargo"
          ? { ...current.present, cargoBox: start }
          : { ...current.present, dock: current.present.dock ? { ...start, round: current.present.dock.round } : null };
        if (sameDraft(before, current.present)) return current;
        return pushHistory({ ...current, present: before }, current.present, sameDraft, false);
      });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function focusProblem(problem: string) {
    const match = /slot\s+(\d+)/i.exec(problem);
    if (!match) return;
    const index = Number(match[1]) - 1;
    if (!draft.slots[index]) return;
    chooseSlot(index);
  }

  const slot = selected !== null ? draft.slots[selected] : undefined;

  return (
    <section className="builder" aria-label="Hull Builder" onKeyDown={onKey}>
      <div className="builder-toolbar" role="toolbar" aria-label="Hull Builder">
        <label>
          Pack
          <select aria-label="Hull pack" value={packId} onChange={(event) => {
            const next = packs.find((item) => item.id === event.target.value);
            setPackId(event.target.value);
            setPackName(next?.name ?? "");
          }}>
            <option value="">Choose a pack</option>
            {packs.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label>
          Hull
          <select aria-label="Hull" value={draft.saved ? draft.id : ""} onChange={(event) => {
            if (!event.target.value) replace(blank("Courier"));
            else loadHull(event.target.value);
          }}>
            <option value="">New hull</option>
            {(pack?.hulls ?? []).map((hull) => <option key={hull.id} value={hull.id}>{hull.name}</option>)}
          </select>
        </label>
        <label className="toolbar-name">
          Name
          <input
            aria-label="Hull name"
            value={draft.name}
            onChange={(event) => commit({ ...draft, name: event.target.value, id: draft.saved ? draft.id : slug(event.target.value) }, true)}
          />
        </label>
        <button type="button" disabled={!packId || problems.length > 0} onClick={() => void saveHull(props.base, packId, document).then(() => {
          setHistory((current) => ({ ...current, present: { ...current.present, saved: true, id: current.present.id } }));
          void refresh(packId);
        }).catch((error: unknown) => {
          setProblems([error instanceof Error ? error.message : "Hull could not be saved."]);
        })}>Save hull</button>
        <button type="button" onClick={props.onOpenDesign}>Open in Design mode</button>
        <div className="toolbar-more" ref={packMenuRef}>
          <button type="button" aria-label="Pack actions" aria-expanded={packMenu} aria-haspopup="menu" onClick={() => setPackMenu((current) => !current)}>⋯</button>
          {packMenu ? (
            <div className="toolbar-menu" role="menu">
              <input aria-label="Pack name" value={packName} onChange={(event) => setPackName(event.target.value)} />
              <button type="button" role="menuitem" onClick={() => void createPack(props.base, packName || "Pack").then((created) => refresh(created.id))}>Create pack</button>
              <button type="button" role="menuitem" disabled={!packId} onClick={() => void renamePack(props.base, packId, packName).then(() => refresh(packId))}>Rename</button>
              <button type="button" role="menuitem" disabled={!packId} onClick={() => void deletePack(props.base, packId).then(() => { setPackId(""); void refresh(); })}>Delete</button>
              <button type="button" role="menuitem" onClick={() => download("pack.json", { kind: "hull-pack", id: packId || "pack", name: packName || "Pack", hulls: [{ id: draft.id, document }] })}>Save pack to file...</button>
              <button type="button" role="menuitem" onClick={() => packFile.current?.click()}>Load pack from file...</button>
            </div>
          ) : null}
        </div>
        <input ref={packFile} className="sr-only" aria-label="Load pack from file" type="file" accept="application/json" onChange={(event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          void file.text().then((text) => importPack(props.base, JSON.parse(text))).then((created) => refresh(created.id));
        }} />
      </div>
      <div className="builder-main">
        <div className="palette" aria-label="Slot palette">
          <button type="button" aria-pressed={paint} onClick={() => setPaint((current) => !current)}>Paint</button>
          {[...SLOT_TYPES.filter((type) => !AREAS.includes(type as "Cargo")), ...AREAS].map((type) => (
            <button
              key={type}
              type="button"
              aria-pressed={armedType === type}
              onClick={() => setArmedType(type)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                setArmedType(type);
                const host = canvas.current;
                if (!host) return;
                const rect = host.getBoundingClientRect();
                const cell = pointerToCell(rect.left + rect.width / 2, rect.top + rect.height / 2, rect, pan, zoom);
                placeType(type, cell.x, cell.y);
              }}
              onPointerDown={(event) => dropAt(type, event)}
            >{type}</button>
          ))}
        </div>
        <div
          ref={canvas}
          className={spaceHeld ? "builder-canvas panning" : "builder-canvas"}
          data-builder-canvas="true"
          data-zoom={zoom}
          data-pan-x={pan.x}
          data-pan-y={pan.y}
          tabIndex={0}
          onPointerDown={(event) => {
            const panGesture = event.button === 1 || spaceHeld;
            if (panGesture) {
              event.preventDefault();
              const origin = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y };
              const move = (next: PointerEvent) => setPan({ x: origin.panX + next.clientX - origin.x, y: origin.panY + next.clientY - origin.y });
              const up = () => {
                window.removeEventListener("pointermove", move);
                window.removeEventListener("pointerup", up);
              };
              window.addEventListener("pointermove", move);
              window.addEventListener("pointerup", up);
              return;
            }
            if (event.button !== 0) return;
            if (event.target !== event.currentTarget && !(event.target instanceof Element && event.target.classList.contains("builder-layer"))) return;
            const start = cellAt(event.clientX, event.clientY);
            if (!start) return;
            const origin = { x: event.clientX, y: event.clientY };
            let dragged = false;
            const move = (next: PointerEvent) => {
              if (Math.hypot(next.clientX - origin.x, next.clientY - origin.y) < 4) return;
              dragged = true;
              const cell = cellAt(next.clientX, next.clientY);
              if (!cell) return;
              setMarquee({
                x: Math.min(start.x, cell.x),
                y: Math.min(start.y, cell.y),
                w: Math.abs(cell.x - start.x),
                h: Math.abs(cell.y - start.y),
              });
            };
            const up = (next: PointerEvent) => {
              window.removeEventListener("pointermove", move);
              window.removeEventListener("pointerup", up);
              const cell = cellAt(next.clientX, next.clientY);
              setMarquee(null);
              if (dragged && cell) {
                const box = {
                  x: Math.min(start.x, cell.x),
                  y: Math.min(start.y, cell.y),
                  w: Math.abs(cell.x - start.x),
                  h: Math.abs(cell.y - start.y),
                };
                const hits = draft.slots.flatMap((slot, index) => (
                  slot.x >= box.x - 0.5 && slot.x <= box.x + box.w + 0.5 && slot.y >= box.y - 0.5 && slot.y <= box.y + box.h + 0.5 ? [index] : []
                ));
                setSelectedSlots(hits);
                setSelected(hits[0] ?? null);
                setSelectedArea(null);
                if (hits.length > 0) setTab("Slot");
                return;
              }
              if (armedType && cell) placeType(armedType, cell.x, cell.y);
              else {
                setSelected(null);
                setSelectedSlots([]);
                setSelectedArea(null);
              }
            };
            window.addEventListener("pointermove", move);
            window.addEventListener("pointerup", up);
          }}
        >
          <div className="builder-zoom">
            <button type="button" aria-label="Zoom out" onClick={() => setZoom((current) => clampZoom(current - 0.25))}>−</button>
            <button type="button" aria-label="Zoom in" onClick={() => setZoom((current) => clampZoom(current + 0.25))}>+</button>
          </div>
          <div className="builder-layer" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
            {draft.cargoBox ? (
              <button
                type="button"
                className="builder-area"
                aria-label="Cargo"
                aria-pressed={selectedArea === "cargo"}
                data-builder-area="cargo"
                data-w={draft.cargoBox.w}
                data-h={draft.cargoBox.h}
                style={{ left: cellToLayer(draft.cargoBox.x, draft.cargoBox.y).x, top: cellToLayer(draft.cargoBox.x, draft.cargoBox.y).y, width: draft.cargoBox.w * 32, height: draft.cargoBox.h * 32, background: slotPaint("Cargo").fill, color: slotPaint("Cargo").ink }}
                onPointerDown={(event) => startAreaDrag("cargo", event, false)}
              >
                <span className="marker">{slotPaint("Cargo").marker}</span>
                Cargo
                <span className="builder-handle" aria-label="Resize cargo" onPointerDown={(event) => startAreaDrag("cargo", event, true)} />
              </button>
            ) : null}
            {draft.dock ? (
              <button
                type="button"
                className="builder-area"
                aria-label="Space dock"
                aria-pressed={selectedArea === "dock"}
                data-builder-area="dock"
                data-w={draft.dock.w}
                data-h={draft.dock.h}
                style={{ left: cellToLayer(draft.dock.x, draft.dock.y).x, top: cellToLayer(draft.dock.x, draft.dock.y).y, width: draft.dock.w * 32, height: draft.dock.h * 32, background: slotPaint("SpaceDock").fill, color: slotPaint("SpaceDock").ink }}
                onPointerDown={(event) => startAreaDrag("dock", event, false)}
              >
                <span className="marker">{slotPaint("SpaceDock").marker}</span>
                Dock
                <span className="builder-handle" aria-label="Resize dock" onPointerDown={(event) => startAreaDrag("dock", event, true)} />
              </button>
            ) : null}
            {draft.slots.map((item, index) => {
              const paintStyle = slotPaint(item.type);
              const point = cellToLayer(item.x, item.y);
              return (
                <button
                  key={`${item.type}-${index}`}
                  type="button"
                  className="tile filled"
                  data-builder-slot={index}
                  data-slot-x={item.x}
                  data-slot-y={item.y}
                  aria-label={item.type}
                  aria-pressed={selectedSlots.includes(index)}
                  style={{ left: point.x, top: point.y, background: paintStyle.fill, color: paintStyle.ink, ["--tile-fill" as string]: paintStyle.fill }}
                  onPointerDown={(event) => startSlotDrag(index, event)}
                >
                  <span className="marker">{paintStyle.marker}</span>
                  <span className="tile-count">{item.required ? `needs ${item.count}` : `up to ${item.count}`}</span>
                </button>
              );
            })}
            {preview ? (
              <div
                className="tile builder-preview"
                data-builder-preview="true"
                style={{ left: cellToLayer(preview.x, preview.y).x, top: cellToLayer(preview.x, preview.y).y, background: slotPaint(preview.type).fill, color: slotPaint(preview.type).ink }}
              >
                <span className="marker">{slotPaint(preview.type).marker}</span>
                <span className="tile-count">up to 1</span>
              </div>
            ) : null}
            {guides.x !== null ? <div className="builder-guide vertical" style={{ left: cellToLayer(guides.x, 0).x }} /> : null}
            {guides.y !== null ? <div className="builder-guide horizontal" style={{ top: cellToLayer(0, guides.y).y }} /> : null}
            {marquee ? <div className="builder-marquee" style={{ left: cellToLayer(marquee.x, marquee.y).x, top: cellToLayer(marquee.x, marquee.y).y, width: Math.max(4, marquee.w * 32), height: Math.max(4, marquee.h * 32) }} /> : null}
          </div>
        </div>
        <form className="inspector" aria-label="Hull inspector" onSubmit={(event) => event.preventDefault()}>
          <div className="inspector-tabs" role="tablist" aria-label="Inspector">
            {TABS.map((item) => (
              <button key={item} type="button" role="tab" aria-label={item === "Advanced" ? "Advanced (JSON)" : undefined} aria-selected={tab === item} onClick={() => setTab(item)}>{item === "Advanced" ? "JSON" : item}</button>
            ))}
          </div>
          {tab === "Hull" ? (
            <div className="inspector-body">
              <label>
                Class name
                <input aria-label="Class name" value={draft.name} onChange={(event) => commit({ ...draft, name: event.target.value, id: draft.saved ? draft.id : slug(event.target.value) }, true)} />
              </label>
              <p className="meta">Custom · {draft.id}</p>
              <label>
                Hull kind
                <select aria-label="Hull kind" value={draft.category} onChange={(event) => commit({ ...draft, category: event.target.value === "StarbaseHull" ? "StarbaseHull" : "ShipHull" })}>
                  <option value="ShipHull">Ship</option>
                  <option value="StarbaseHull">Starbase</option>
                </select>
              </label>
              <label>
                Size class
                <select aria-label="Size class" value={draft.sizeClass} onChange={(event) => {
                  const sizeClass = event.target.value;
                  const rank = SIZE_RANKS[sizeClass as (typeof SIZE_CLASSES)[number]];
                  commit({ ...draft, sizeClass, sizeRank: rank ?? draft.sizeRank });
                }}>
                  {SIZE_CLASSES.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </label>
              <label>Size rank <input aria-label="Size rank" type="number" value={draft.sizeRank} onChange={(event) => commit({ ...draft, sizeRank: Number(event.target.value) })} /></label>
              <label>Mass <input aria-label="Hull mass" type="number" value={draft.mass} onChange={(event) => commit({ ...draft, mass: Number(event.target.value) })} /></label>
              <label>Armor <input aria-label="Hull armor" type="number" value={draft.armor} onChange={(event) => commit({ ...draft, armor: Number(event.target.value) })} /></label>
              <label>Cargo <input aria-label="Hull cargo" type="number" value={draft.cargo} onChange={(event) => commit({ ...draft, cargo: Number(event.target.value) })} /></label>
              <label>Fuel <input aria-label="Hull fuel" type="number" value={draft.fuel} onChange={(event) => commit({ ...draft, fuel: Number(event.target.value) })} /></label>
              <label>Resources <input aria-label="Hull resources" type="number" value={draft.resources} onChange={(event) => commit({ ...draft, resources: Number(event.target.value) })} /></label>
              <label>Ironium <input aria-label="Hull ironium" type="number" value={draft.ironium} onChange={(event) => commit({ ...draft, ironium: Number(event.target.value) })} /></label>
              <label>Boranium <input aria-label="Hull boranium" type="number" value={draft.boranium} onChange={(event) => commit({ ...draft, boranium: Number(event.target.value) })} /></label>
              <label>Germanium <input aria-label="Hull germanium" type="number" value={draft.germanium} onChange={(event) => commit({ ...draft, germanium: Number(event.target.value) })} /></label>
              <label className="lock-toggle">
                <input type="checkbox" checked={attested} onChange={(event) => setAttested(event.target.checked)} />
                I attest this art is original or licensed for this game.
              </label>
              <input aria-label="Hull art" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void upload(file);
              }} />
            </div>
          ) : null}
          {tab === "Slot" ? (
            <div className="inspector-body">
              {slot && selected !== null ? (
                <>
                  <label>
                    Type
                    <select aria-label="Slot type" value={slot.type} onChange={(event) => commit({ ...draft, slots: draft.slots.map((item, index) => index === selected ? { ...item, type: event.target.value } : item) })}>
                      {SLOT_NAMES.map((type) => <option key={type} value={type}>{type}</option>)}
                    </select>
                  </label>
                  <label>
                    Count
                    <input aria-label="Slot count" type="number" value={slot.count} onChange={(event) => {
                      const count = Number(event.target.value);
                      commit({ ...draft, slots: draft.slots.map((item, index) => index === selected ? { ...item, count } : item) });
                    }} />
                  </label>
                  <label className="lock-toggle">
                    <input aria-label="Slot required" type="checkbox" checked={slot.required} onChange={(event) => commit({ ...draft, slots: draft.slots.map((item, index) => index === selected ? { ...item, required: event.target.checked } : item) })} />
                    Required
                  </label>
                  <label>X <input aria-label="Slot x" type="number" step={0.25} value={slot.x} onChange={(event) => commit({ ...draft, slots: draft.slots.map((item, index) => index === selected ? { ...item, x: snapCell(Number(event.target.value)) } : item) })} /></label>
                  <label>Y <input aria-label="Slot y" type="number" step={0.25} value={slot.y} onChange={(event) => commit({ ...draft, slots: draft.slots.map((item, index) => index === selected ? { ...item, y: snapCell(Number(event.target.value)) } : item) })} /></label>
                  <div className="row-actions">
                    <button type="button" onClick={() => {
                      commit({ ...draft, slots: [...draft.slots, { ...slot, x: snapCell(slot.x + 1) }] });
                      setSelected(draft.slots.length);
                    }}>Duplicate</button>
                    <button type="button" onClick={() => {
                      commit({ ...draft, slots: draft.slots.filter((_, index) => index !== selected) });
                      setSelected(null);
                    }}>Delete slot</button>
                  </div>
                </>
              ) : <p>Select a slot.</p>}
            </div>
          ) : null}
          {tab === "Requirements" ? (
            <fieldset className="inspector-body">
              <legend>Requirements</legend>
              <div className="chips">
                {PRTS.map((prt) => (
                  <button key={prt} type="button" aria-pressed={draft.requiresPRT.includes(prt)} onClick={() => commit({
                    ...draft,
                    requiresPRT: draft.requiresPRT.includes(prt) ? draft.requiresPRT.filter((item) => item !== prt) : [...draft.requiresPRT, prt],
                  })}>{prt}</button>
                ))}
              </div>
              <div className="chips">
                {LRTS.map((lrt) => (
                  <button key={lrt} type="button" aria-pressed={draft.requiresLRT.includes(lrt)} onClick={() => commit({
                    ...draft,
                    requiresLRT: draft.requiresLRT.includes(lrt) ? draft.requiresLRT.filter((item) => item !== lrt) : [...draft.requiresLRT, lrt],
                  })}>{lrt}</button>
                ))}
              </div>
              {FIELDS.map((field) => (
                <label key={field}>
                  {field}
                  <input aria-label={field} type="number" min={0} max={42} value={draft.techLevel[field]} onChange={(event) => commit({ ...draft, techLevel: { ...draft.techLevel, [field]: Number(event.target.value) } })} />
                </label>
              ))}
            </fieldset>
          ) : null}
          {tab === "Advanced" ? (
            <div className="inspector-body">
              <label>
                Requirements JSON
                <textarea aria-label="Requirements JSON" value={requirementsText} onChange={(event) => applyRequirements(event.target.value)} />
              </label>
              <label>
                Hull JSON
                <textarea aria-label="Hull JSON" value={jsonText} onChange={(event) => applyJson(event.target.value)} />
              </label>
            </div>
          ) : null}
        </form>
      </div>
      <div className={statusOpen ? "builder-status open" : "builder-status"} role="status">
        <button type="button" className="status-toggle" aria-expanded={statusOpen} onClick={() => setStatusOpen((current) => !current)}>
          {problems.length === 0 ? "No problems" : `${problems.length} problem${problems.length === 1 ? "" : "s"}`}
        </button>
        {problems.map((problem) => (
          <button key={problem} type="button" className="status-toggle error" onClick={() => focusProblem(problem)}>{problem}</button>
        ))}
      </div>
    </section>
  );
}

function blank(name: string): HullDraft {
  return {
    id: slug(name),
    name,
    saved: false,
    category: "ShipHull",
    sizeClass: "small",
    sizeRank: 1,
    mass: 20,
    armor: 20,
    cargo: 0,
    fuel: 50,
    resources: 10,
    ironium: 4,
    boranium: 2,
    germanium: 4,
    slots: [],
    cargoBox: null,
    dock: null,
    techLevel: { energy: 0, weapons: 0, propulsion: 0, construction: 0, electronics: 0, biotechnology: 0, miniaturization: 0, planetary: 0 },
    requiresPRT: [],
    requiresLRT: [],
    image: null,
  };
}

function toDocument(draft: HullDraft): Record<string, unknown> {
  return {
    id: draft.id,
    name: draft.name,
    origin: "custom",
    category: draft.category,
    mass: draft.mass,
    sizeClass: draft.sizeClass,
    sizeRank: draft.sizeRank,
    cost: { resources: draft.resources, ironium: draft.ironium, boranium: draft.boranium, germanium: draft.germanium },
    stats: { armor: draft.armor, cargoCapacity: draft.cargo, fuelCapacity: draft.fuel },
    slots: draft.slots.map((slot) => ({ type: slot.type, count: slot.count, required: slot.required })),
    layout: {
      unit: "cell",
      source: "custom",
      slotPositions: draft.slots.map((slot) => ({ x: slot.x, y: slot.y })),
      cargo: draft.cargoBox,
      spaceDock: draft.dock,
    },
    techLevel: draft.techLevel,
    requiresPRT: draft.requiresPRT,
    requiresLRT: draft.requiresLRT,
    bannedPRT: [],
    bannedLRT: [],
    ...(draft.image ? { image: draft.image } : {}),
  };
}

function draftFromDocument(source: Record<string, unknown>, id: string, name: string): HullDraft {
  const base = blank(typeof source.name === "string" ? source.name : name);
  const restored = fromDocument(source, { ...base, id, saved: true }) ?? { ...base, id, saved: true };
  const cost = source.cost && typeof source.cost === "object" ? source.cost as Record<string, unknown> : {};
  const stats = source.stats && typeof source.stats === "object" ? source.stats as Record<string, unknown> : {};
  const layout = source.layout && typeof source.layout === "object" ? source.layout as { cargo?: HullDraft["cargoBox"]; spaceDock?: HullDraft["dock"] } : {};
  return {
    ...restored,
    id,
    saved: true,
    category: source.category === "StarbaseHull" ? "StarbaseHull" : "ShipHull",
    sizeClass: typeof source.sizeClass === "string" ? source.sizeClass : restored.sizeClass,
    sizeRank: typeof source.sizeRank === "number" ? source.sizeRank : restored.sizeRank,
    mass: typeof source.mass === "number" ? source.mass : restored.mass,
    armor: typeof stats.armor === "number" ? stats.armor : restored.armor,
    cargo: typeof stats.cargoCapacity === "number" ? stats.cargoCapacity : restored.cargo,
    fuel: typeof stats.fuelCapacity === "number" ? stats.fuelCapacity : restored.fuel,
    resources: typeof cost.resources === "number" ? cost.resources : restored.resources,
    ironium: typeof cost.ironium === "number" ? cost.ironium : restored.ironium,
    boranium: typeof cost.boranium === "number" ? cost.boranium : restored.boranium,
    germanium: typeof cost.germanium === "number" ? cost.germanium : restored.germanium,
    cargoBox: layout.cargo ?? null,
    dock: layout.spaceDock ?? null,
    image: typeof source.image === "string" ? source.image : null,
  };
}

function fromDocument(source: Record<string, unknown>, previous: HullDraft): HullDraft | null {
  if (typeof source.name !== "string") return null;
  const slots = Array.isArray(source.slots) ? source.slots : [];
  const layout = source.layout && typeof source.layout === "object" ? source.layout as { slotPositions?: { x: number; y: number }[] } : {};
  const positions = layout.slotPositions ?? [];
  const tech = source.techLevel && typeof source.techLevel === "object" ? source.techLevel as Partial<TechLevels> : {};
  return {
    ...previous,
    id: previous.saved ? previous.id : (typeof source.id === "string" ? source.id : previous.id),
    name: source.name,
    slots: slots.flatMap((slot, index) => {
      if (!slot || typeof slot !== "object") return [];
      const row = slot as { type?: unknown; count?: unknown; required?: unknown };
      if (typeof row.type !== "string") return [];
      const point = positions[index];
      return [{ type: row.type, count: typeof row.count === "number" ? row.count : 1, required: row.required === true, x: point?.x ?? index, y: point?.y ?? 0 }];
    }),
    techLevel: { ...previous.techLevel, ...tech },
    requiresPRT: Array.isArray(source.requiresPRT) ? source.requiresPRT.filter((item): item is string => typeof item === "string") : previous.requiresPRT,
    requiresLRT: Array.isArray(source.requiresLRT) ? source.requiresLRT.filter((item): item is string => typeof item === "string") : previous.requiresLRT,
  };
}

function sameDraft(left: HullDraft, right: HullDraft): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function slug(name: string): string {
  const next = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32);
  return next || "hull";
}

function download(name: string, body: unknown): void {
  const blob = new Blob([JSON.stringify(body, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = window.document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
