import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type WheelEvent } from "react";
import type { HullPack, TechLevels } from "@jason-stars/contracts";
import { validateHullDocument } from "@jason-stars/engine/design/client";
import { createPack, deletePack, fetchPacks, importPack, renamePack, saveArt, saveHull } from "./api";
import { cropSquare } from "./crop";
import { pushHistory, redoHistory, resetHistory, undoHistory, type History } from "./edits";
import { SLOT_TYPES } from "./slotStyle";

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
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      event.preventDefault();
      event.stopPropagation();
      setHistory((current) => (key === "y" || event.shiftKey ? redoHistory(current) : undoHistory(current)));
    }
    window.addEventListener("keydown", onWindowKey, true);
    return () => window.removeEventListener("keydown", onWindowKey, true);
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
  }

  function snap(value: number): number {
    return Math.round(value * 4) / 4;
  }

  function dropAt(type: string, event: ReactPointerEvent<HTMLButtonElement>) {
    const host = canvas.current;
    if (!host) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const start = { x: event.clientX, y: event.clientY };
    const move = (next: PointerEvent) => {
      if (Math.hypot(next.clientX - start.x, next.clientY - start.y) < 4) return;
    };
    const up = (next: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      const rect = host.getBoundingClientRect();
      if (next.clientX < rect.left || next.clientX > rect.right || next.clientY < rect.top || next.clientY > rect.bottom) return;
      const x = snap((next.clientX - rect.left) / 32 - 4);
      const y = snap((next.clientY - rect.top) / 32 - 4);
      setHistory((current) => {
        const present = current.present;
        const nextDraft = type === "Cargo"
          ? { ...present, cargoBox: { x, y, w: 2, h: 1 } }
          : type === "SpaceDock"
            ? { ...present, dock: { x, y, w: 1, h: 1, round: true } }
            : { ...present, slots: [...present.slots, { type, count: 1, required: type === "Engine", x, y }] };
        return pushHistory(current, nextDraft, sameDraft, false);
      });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function onKey(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (selected === null) return;
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) return;
    const step = event.shiftKey ? 1 : 0.25;
    const delta = event.key === "ArrowLeft" ? [-step, 0] : event.key === "ArrowRight" ? [step, 0] : event.key === "ArrowUp" ? [0, -step] : event.key === "ArrowDown" ? [0, step] : null;
    if (delta) {
      event.preventDefault();
      commit({
        ...draft,
        slots: draft.slots.map((slot, index) => index === selected ? { ...slot, x: snap(slot.x + (delta[0] ?? 0)), y: snap(slot.y + (delta[1] ?? 0)) } : slot),
      });
    }
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      commit({ ...draft, slots: draft.slots.filter((_, index) => index !== selected) });
      setSelected(null);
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

  function chooseSlot(index: number) {
    setSelected(index);
    setTab("Slot");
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
          {[...SLOT_TYPES.filter((type) => !AREAS.includes(type as "Cargo")), ...AREAS].map((type) => (
            <button key={type} type="button" onPointerDown={(event) => dropAt(type, event)}>{type}</button>
          ))}
        </div>
        <div
          ref={canvas}
          className="builder-canvas"
          data-builder-canvas="true"
          data-zoom={zoom}
          tabIndex={0}
          onWheel={(event: WheelEvent<HTMLDivElement>) => {
            event.preventDefault();
            setZoom((current) => Math.min(2, Math.max(0.5, Math.round((current + (event.deltaY < 0 ? 0.25 : -0.25)) * 4) / 4)));
          }}
          onPointerDown={(event) => {
            if (event.target !== event.currentTarget) return;
            const origin = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y };
            const move = (next: PointerEvent) => setPan({ x: origin.panX + next.clientX - origin.x, y: origin.panY + next.clientY - origin.y });
            const up = () => {
              window.removeEventListener("pointermove", move);
              window.removeEventListener("pointerup", up);
            };
            window.addEventListener("pointermove", move);
            window.addEventListener("pointerup", up);
          }}
        >
          <div className="builder-layer" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
            {draft.slots.map((item, index) => (
              <button
                key={`${item.type}-${index}`}
                type="button"
                className="tile filled"
                aria-pressed={selected === index}
                style={{ left: (item.x + 4) * 32, top: (item.y + 4) * 32 }}
                onClick={() => chooseSlot(index)}
              >
                {item.type}
              </button>
            ))}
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
                  <label>X <input aria-label="Slot x" type="number" step={0.25} value={slot.x} onChange={(event) => commit({ ...draft, slots: draft.slots.map((item, index) => index === selected ? { ...item, x: snap(Number(event.target.value)) } : item) })} /></label>
                  <label>Y <input aria-label="Slot y" type="number" step={0.25} value={slot.y} onChange={(event) => commit({ ...draft, slots: draft.slots.map((item, index) => index === selected ? { ...item, y: snap(Number(event.target.value)) } : item) })} /></label>
                  <div className="row-actions">
                    <button type="button" onClick={() => {
                      commit({ ...draft, slots: [...draft.slots, { ...slot, x: snap(slot.x + 1) }] });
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
