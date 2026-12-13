import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type WheelEvent } from "react";
import type { HullPack, TechLevels } from "@jason-stars/contracts";
import { validateHullDocument } from "@jason-stars/engine/design/client";
import { createPack, deletePack, fetchPacks, importPack, renamePack, saveArt, saveHull } from "./api";
import { cropSquare } from "./crop";
import { SLOT_TYPES } from "./slotStyle";

const FIELDS = ["energy", "weapons", "propulsion", "construction", "electronics", "biotechnology", "miniaturization", "planetary"] as const;
const PRTS = ["HE", "AR", "JoAT", "IL", "WM"];
const LRTS = ["IFE", "TT", "ARM", "ISB", "GR"];
const SLOT_NAMES = SLOT_TYPES.filter((type) => type !== "Cargo" && type !== "SpaceDock");
const AREAS = ["Cargo", "SpaceDock"] as const;

type SlotDraft = { type: string; count: number; required: boolean; x: number; y: number };

type HullDraft = {
  id: string;
  name: string;
  saved: boolean;
  category: "ShipHull" | "StarbaseHull";
  mass: number;
  armor: number;
  cargo: number;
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
  const [draft, setDraft] = useState<HullDraft>(blank("Courier"));
  const [selected, setSelected] = useState<number | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [attested, setAttested] = useState(false);
  const [jsonText, setJsonText] = useState("");
  const [requirementsText, setRequirementsText] = useState("");
  const canvas = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const packFile = useRef<HTMLInputElement>(null);
  const document = useMemo(() => toDocument(draft), [draft]);

  useEffect(() => {
    void fetchPacks(props.base).then(setPacks).catch(() => setPacks([]));
  }, [props.base]);

  useEffect(() => {
    setJsonText(JSON.stringify(document, null, 2));
    setRequirementsText(JSON.stringify({ techLevel: draft.techLevel, requiresPRT: draft.requiresPRT, requiresLRT: draft.requiresLRT }, null, 2));
    const checked = validateHullDocument(document, SLOT_NAMES);
    setProblems(checked.ok ? [] : checked.problems);
  }, [document, draft]);

  async function refresh(nextId?: string) {
    const next = await fetchPacks(props.base);
    setPacks(next);
    if (nextId) setPackId(nextId);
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
      setDraft((current) => {
        if (type === "Cargo") return { ...current, cargoBox: { x, y, w: 2, h: 1 } };
        if (type === "SpaceDock") return { ...current, dock: { x, y, w: 1, h: 1, round: true } };
        return { ...current, slots: [...current.slots, { type, count: 1, required: type === "Engine", x, y }] };
      });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function onKey(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "z" && (event.ctrlKey || event.metaKey)) return;
    if (selected === null) return;
    const step = event.shiftKey ? 1 : 0.25;
    const delta = event.key === "ArrowLeft" ? [-step, 0] : event.key === "ArrowRight" ? [step, 0] : event.key === "ArrowUp" ? [0, -step] : event.key === "ArrowDown" ? [0, step] : null;
    if (delta) {
      event.preventDefault();
      setDraft((current) => ({
        ...current,
        slots: current.slots.map((slot, index) => index === selected ? { ...slot, x: snap(slot.x + (delta[0] ?? 0)), y: snap(slot.y + (delta[1] ?? 0)) } : slot),
      }));
    }
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      setDraft((current) => ({ ...current, slots: current.slots.filter((_, index) => index !== selected) }));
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
      if (next) setDraft(next);
    } catch {
      setProblems(["Hull JSON is not valid."]);
    }
  }

  function applyRequirements(text: string) {
    setRequirementsText(text);
    try {
      const parsed = JSON.parse(text) as { techLevel?: Partial<TechLevels>; requiresPRT?: string[]; requiresLRT?: string[] };
      setDraft((current) => ({
        ...current,
        techLevel: { ...current.techLevel, ...parsed.techLevel },
        requiresPRT: Array.isArray(parsed.requiresPRT) ? parsed.requiresPRT.filter((item) => PRTS.includes(item)) : current.requiresPRT,
        requiresLRT: Array.isArray(parsed.requiresLRT) ? parsed.requiresLRT.filter((item) => LRTS.includes(item)) : current.requiresLRT,
      }));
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
      setDraft((current) => ({ ...current, image }));
    } catch (error) {
      setProblems([error instanceof Error ? error.message : "Art upload failed."]);
    }
  }

  return (
    <section className="builder" aria-label="Hull Builder" onKeyDown={onKey}>
      <div className="pack-manager">
        <h2>Hull packs</h2>
        <ul>
          {packs.map((pack) => (
            <li key={pack.id}>
              <button type="button" aria-pressed={pack.id === packId} onClick={() => { setPackId(pack.id); setPackName(pack.name); }}>{pack.name}</button>
            </li>
          ))}
        </ul>
        <input aria-label="Pack name" value={packName} onChange={(event) => setPackName(event.target.value)} />
        <div className="row-actions">
          <button type="button" onClick={() => void createPack(props.base, packName || "Pack").then((pack) => refresh(pack.id))}>Create pack</button>
          <button type="button" disabled={!packId} onClick={() => void renamePack(props.base, packId, packName).then(() => refresh(packId))}>Rename</button>
          <button type="button" disabled={!packId} onClick={() => void deletePack(props.base, packId).then(() => { setPackId(""); void refresh(); })}>Delete</button>
          <button type="button" onClick={() => download("pack.json", { kind: "hull-pack", id: packId || "pack", name: packName || "Pack", hulls: [{ id: draft.id, document }] })}>Save pack to file...</button>
          <button type="button" onClick={() => packFile.current?.click()}>Load pack from file...</button>
        </div>
        <input ref={packFile} className="sr-only" aria-label="Load pack from file" type="file" accept="application/json" onChange={(event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          void file.text().then((text) => importPack(props.base, JSON.parse(text))).then((pack) => refresh(pack.id));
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
          {draft.slots.map((slot, index) => (
            <button
              key={`${slot.type}-${index}`}
              type="button"
              className="tile filled"
              aria-pressed={selected === index}
              style={{ left: (slot.x + 4) * 32, top: (slot.y + 4) * 32 }}
              onClick={() => setSelected(index)}
            >
              {slot.type}
            </button>
          ))}
          </div>
        </div>
        <form className="inspector" aria-label="Hull inspector" onSubmit={(event) => event.preventDefault()}>
          <label>
            Class name
            <input aria-label="Class name" value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value, id: current.saved ? current.id : slug(event.target.value) }))} />
          </label>
          <p className="meta">Custom · {draft.id}</p>
          <label>Mass <input aria-label="Hull mass" type="number" value={draft.mass} onChange={(event) => setDraft({ ...draft, mass: Number(event.target.value) })} /></label>
          <label>Armor <input aria-label="Hull armor" type="number" value={draft.armor} onChange={(event) => setDraft({ ...draft, armor: Number(event.target.value) })} /></label>
          {selected !== null && draft.slots[selected] ? (
            <label>
              Count
              <input aria-label="Slot count" type="number" value={draft.slots[selected].count} onChange={(event) => {
                const count = Number(event.target.value);
                setDraft((current) => ({ ...current, slots: current.slots.map((slot, index) => index === selected ? { ...slot, count } : slot) }));
              }} />
            </label>
          ) : null}
          <ul className="messages">{problems.map((problem) => <li key={problem} className="error">{problem}</li>)}</ul>
          <div className="row-actions">
            <button type="button" disabled={!packId || problems.length > 0} onClick={() => void saveHull(props.base, packId, document).then(() => setDraft((current) => ({ ...current, saved: true })))}>Save hull</button>
            <button type="button" onClick={props.onOpenDesign}>Open in Design mode</button>
          </div>
          <label className="lock-toggle">
            <input type="checkbox" checked={attested} onChange={(event) => setAttested(event.target.checked)} />
            I attest this art is original or licensed for this game.
          </label>
          <input ref={fileRef} aria-label="Hull art" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void upload(file);
          }} />
          {props.previewAs ? (
            <fieldset>
              <legend>Requirements</legend>
              <div className="chips">
                {PRTS.map((prt) => (
                  <button key={prt} type="button" aria-pressed={draft.requiresPRT.includes(prt)} onClick={() => setDraft((current) => ({
                    ...current,
                    requiresPRT: current.requiresPRT.includes(prt) ? current.requiresPRT.filter((item) => item !== prt) : [...current.requiresPRT, prt],
                  }))}>{prt}</button>
                ))}
              </div>
              <div className="chips">
                {LRTS.map((lrt) => (
                  <button key={lrt} type="button" aria-pressed={draft.requiresLRT.includes(lrt)} onClick={() => setDraft((current) => ({
                    ...current,
                    requiresLRT: current.requiresLRT.includes(lrt) ? current.requiresLRT.filter((item) => item !== lrt) : [...current.requiresLRT, lrt],
                  }))}>{lrt}</button>
                ))}
              </div>
              {FIELDS.map((field) => (
                <label key={field}>
                  {field}
                  <input aria-label={field} type="number" min={0} max={42} value={draft.techLevel[field]} onChange={(event) => setDraft((current) => ({ ...current, techLevel: { ...current.techLevel, [field]: Number(event.target.value) } }))} />
                </label>
              ))}
            </fieldset>
          ) : null}
          <label>
            Requirements JSON
            <textarea aria-label="Requirements JSON" value={requirementsText} onChange={(event) => applyRequirements(event.target.value)} />
          </label>
          <label>
            Hull JSON
            <textarea aria-label="Hull JSON" value={jsonText} onChange={(event) => applyJson(event.target.value)} />
          </label>
        </form>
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
    mass: 20,
    armor: 20,
    cargo: 0,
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
    sizeClass: "small",
    sizeRank: 1,
    cost: { resources: draft.resources, ironium: draft.ironium, boranium: draft.boranium, germanium: draft.germanium },
    stats: { armor: draft.armor, cargoCapacity: draft.cargo, fuelCapacity: 50 },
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
