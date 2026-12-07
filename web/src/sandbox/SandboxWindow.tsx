import { useEffect, useMemo, useState } from "react";
import type { DesignMessage, DesignSpec, ShipDesign } from "@jason-stars/contracts";
import { LRTS, PRTS, defaultRace } from "@jason-stars/engine/race";
import { ApiError } from "../api";
import { fetchDesigns } from "../designer/api";
import "../designer/designer.css";

type Levels = ShipDesign extends never ? never : {
  energy: number;
  weapons: number;
  propulsion: number;
  construction: number;
  electronics: number;
  biotechnology: number;
  miniaturization: number;
  planetary: number;
};

const FIELDS: (keyof Levels)[] = ["energy", "weapons", "propulsion", "construction", "electronics", "biotechnology", "miniaturization", "planetary"];

type Context = {
  prt: string;
  lrts: string[];
  techLevels: Levels;
  ignoreTech: boolean;
  includeMt: boolean;
  movementModel: "repo" | "stars";
  cloakModel: "units" | "percentSum";
};

type Row = { id: string; spec: DesignSpec; messages: DesignMessage[]; metrics: Record<string, number>; unknown: string[] };

const STORAGE = "jason-stars.sandbox-set";

export function SandboxWindow(props: { onClose: () => void }) {
  const [context, setContext] = useState<Context>(() => demoContext());
  const [designs, setDesigns] = useState<ShipDesign[]>([]);
  const [hulls, setHulls] = useState<{ id: string; name: string; kind: "ship" | "starbase"; available: boolean }[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [name, setName] = useState("Comparison");
  const [baselineId, setBaselineId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [hideZero, setHideZero] = useState(true);
  const [battleReady, setBattleReady] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE);
    if (!saved) return;
    try {
      const parsed = JSON.parse(saved) as { name?: string; context?: Context; designs?: ShipDesign[]; baselineId?: string };
      if (parsed.context) setContext(parsed.context);
      if (parsed.designs) setDesigns(parsed.designs);
      if (parsed.name) setName(parsed.name);
      if (parsed.baselineId) setBaselineId(parsed.baselineId);
    } catch {
      setError("The saved sandbox set could not be read.");
    }
  }, []);

  useEffect(() => {
    window.localStorage.setItem(STORAGE, JSON.stringify({ name, context, designs, baselineId }));
  }, [name, context, designs, baselineId]);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/sandbox/battle")
      .then((response) => response.json())
      .then((body: { available?: boolean }) => {
        if (!cancelled) setBattleReady(body.available === true);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/sandbox/hulls", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(context) })
      .then((response) => response.json())
      .then((body: { hulls?: { id: string; name: string; kind: "ship" | "starbase"; available: boolean }[] }) => {
        if (!cancelled) setHulls(body.hulls ?? []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [context]);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/sandbox/evaluate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ context, designs, movementModel: context.movementModel, cloakModel: context.cloakModel }),
    })
      .then(async (response) => {
        const body = (await response.json()) as { rows?: Row[]; message?: string };
        if (!response.ok) throw new ApiError(body.message ?? "Compare failed.");
        if (!cancelled) setRows(body.rows ?? []);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : "Compare failed.");
      });
    return () => {
      cancelled = true;
    };
  }, [context, designs]);

  const baseline = rows.find((row) => row.id === baselineId) ?? rows[0];
  const lines = useMemo(() => tableLines(rows, baseline, hideZero), [rows, baseline, hideZero]);

  function addHull(hullId: string) {
    const hull = hulls.find((item) => item.id === hullId);
    if (!hull) return;
    const design: ShipDesign = {
      id: `sandbox-${designs.length + 1}`,
      empireId: "sandbox",
      kind: hull.kind,
      name: hull.name,
      notes: "",
      hullId,
      imageIndex: 0,
      slots: [],
      version: 0,
      createdTurn: 0,
      libraryVersion: "",
      ownerKind: "own",
      obsolete: false,
    };
    setDesigns((current) => [...current, design]);
  }

  function exportSet() {
    const blob = new Blob([JSON.stringify({ id: slug(name), name, notes: "", context, designs, baselineId, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), libraryVersion: "" }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${slug(name) || "sandbox"}.sandbox.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function downloadCsv() {
    const header = ["stat", ...rows.map((row) => designs.find((item) => item.id === row.id)?.name ?? row.id)];
    const body = lines.map((line) => [line.label, ...line.values.map((value) => value.text)]);
    const csv = [header, ...body].map((cells) => cells.map((cell) => `"${cell.replaceAll("\"", "\"\"")}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${slug(name) || "sandbox"}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="designer classic">
      <div className="designer-frame">
        <header className="designer-title">
          <h1>Balance Sandbox</h1>
          <div className="title-actions">
            <button type="button" disabled={!battleReady} title={battleReady ? "Run a quick battle" : "Battle engine not installed"}>Quick battle</button>
            <button type="button" onClick={exportSet}>Export</button>
            <button type="button" onClick={downloadCsv}>CSV</button>
            <button type="button" onClick={props.onClose}>Close</button>
          </div>
        </header>
        {error ? <p className="banner" role="alert">{error}</p> : null}
        <section className="stage" aria-label="Sandbox context">
          <label>Set name <input aria-label="Set name" value={name} onChange={(event) => setName(event.target.value)} /></label>
          <label>
            PRT
            <select aria-label="PRT" value={context.prt} onChange={(event) => setContext({ ...context, prt: event.target.value })}>
              {PRTS.map((prt) => <option key={prt} value={prt}>{prt}</option>)}
            </select>
          </label>
          <div>
            {LRTS.map((trait) => (
              <label key={trait.id}>
                <input
                  type="checkbox"
                  checked={context.lrts.includes(trait.id)}
                  onChange={(event) => {
                    const lrts = event.target.checked ? [...context.lrts, trait.id] : context.lrts.filter((id) => id !== trait.id);
                    setContext({ ...context, lrts });
                  }}
                />
                {trait.name}
              </label>
            ))}
          </div>
          {FIELDS.map((field) => (
            <label key={field}>
              {field}
              <input
                type="range"
                min={0}
                max={42}
                value={context.techLevels[field]}
                onChange={(event) => setContext({ ...context, techLevels: { ...context.techLevels, [field]: Number(event.target.value) } })}
              />
              <input
                aria-label={field}
                type="number"
                min={0}
                max={42}
                value={context.techLevels[field]}
                onChange={(event) => setContext({ ...context, techLevels: { ...context.techLevels, [field]: Number(event.target.value) } })}
              />
            </label>
          ))}
          <div className="row-actions">
            <button type="button" onClick={() => setContext(demoContext())}>Use demo empire</button>
            <button type="button" onClick={() => setContext({ ...context, techLevels: levels(26) })}>All = 26</button>
            <button type="button" onClick={() => setContext({ ...context, techLevels: levels(42) })}>Max all</button>
            <button type="button" onClick={() => setContext(startingContext(context.prt))}>Race starting tech</button>
          </div>
          <label><input type="checkbox" checked={context.ignoreTech} onChange={(event) => setContext({ ...context, ignoreTech: event.target.checked })} /> Ignore tech limits</label>
          <label><input type="checkbox" checked={context.includeMt} onChange={(event) => setContext({ ...context, includeMt: event.target.checked })} /> Include MT-only parts</label>
          <label>
            Movement
            <select aria-label="Movement model" value={context.movementModel} onChange={(event) => setContext({ ...context, movementModel: event.target.value === "stars" ? "stars" : "repo" })}>
              <option value="repo">repo</option>
              <option value="stars">stars</option>
            </select>
          </label>
          <label>
            Cloak
            <select aria-label="Cloak model" value={context.cloakModel} onChange={(event) => setContext({ ...context, cloakModel: event.target.value === "percentSum" ? "percentSum" : "units" })}>
              <option value="units">units</option>
              <option value="percentSum">percentSum</option>
            </select>
          </label>
          <label><input type="checkbox" checked={hideZero} onChange={(event) => setHideZero(event.target.checked)} /> Hide zero rows</label>
          <label>
            Add hull
            <select aria-label="Add hull" value="" onChange={(event) => addHull(event.target.value)}>
              <option value="">Choose</option>
              {hulls.filter((hull) => hull.available || context.ignoreTech).map((hull) => <option key={hull.id} value={hull.id}>{hull.name}</option>)}
            </select>
          </label>
          <button type="button" onClick={() => void fetchDesigns("ship").then((found) => setDesigns((current) => [...current, ...found.map((item) => ({ ...item }))])).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Could not copy."))}>Copy game designs</button>
          <label>
            Import
            <input
              aria-label="Import sandbox set"
              type="file"
              accept="application/json"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                void file.text().then((text) => {
                  const parsed = JSON.parse(text) as { name?: string; context?: Context; designs?: ShipDesign[]; baselineId?: string };
                  if (!parsed.context || !Array.isArray(parsed.designs)) {
                    setError("That file is not a sandbox set.");
                    return;
                  }
                  if (parsed.name) setName(parsed.name);
                  setContext(parsed.context);
                  setDesigns(parsed.designs);
                  setBaselineId(parsed.baselineId ?? "");
                }).catch(() => setError("That file is not a sandbox set."));
              }}
            />
          </label>
        </section>
        <div className="schematic-wrap">
          <table>
            <thead>
              <tr>
                <th>Stat</th>
                {rows.map((row) => (
                  <th key={row.id}>
                    <button type="button" onClick={() => setBaselineId(row.id)}>{designs.find((item) => item.id === row.id)?.name ?? row.id}{baseline?.id === row.id ? " (base)" : ""}</button>
                    <button type="button" onClick={() => setDesigns((current) => current.filter((item) => item.id !== row.id))}>Remove</button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.label}>
                  <th>{line.label}</th>
                  {line.values.map((value, index) => (
                    <td key={index} style={{ fontWeight: value.best ? 700 : 400, textDecoration: value.worst ? "underline" : "none" }}>
                      {value.text} {value.delta ? <span className="ghost-delta">{value.delta}</span> : null}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function demoContext(): Context {
  return { ...startingContext("JoAT"), techLevels: levels(3), ignoreTech: false, includeMt: false };
}

function startingContext(prt: string): Context {
  const race = defaultRace(PRTS.includes(prt as (typeof PRTS)[number]) ? (prt as (typeof PRTS)[number]) : "JoAT");
  const [energy, weapons, propulsion, construction, electronics, biotechnology] = race.tech;
  return {
    prt: race.prt,
    lrts: [...race.lrts],
    techLevels: {
      energy: energy ?? 0,
      weapons: weapons ?? 0,
      propulsion: propulsion ?? 0,
      construction: construction ?? 0,
      electronics: electronics ?? 0,
      biotechnology: biotechnology ?? 0,
      miniaturization: 0,
      planetary: 0,
    },
    ignoreTech: false,
    includeMt: false,
    movementModel: "repo",
    cloakModel: "units",
  };
}

function levels(value: number): Levels {
  return { energy: value, weapons: value, propulsion: value, construction: value, electronics: value, biotechnology: value, miniaturization: value, planetary: value };
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "sandbox";
}

function tableLines(rows: Row[], baseline: Row | undefined, hideZero: boolean) {
  const specs: { label: string; better: "higher" | "lower" | "neutral"; read: (row: Row) => number }[] = [
    { label: "Resources", better: "lower", read: (row) => row.spec.cost.resources },
    { label: "Ironium", better: "lower", read: (row) => row.spec.cost.ironium },
    { label: "Armor", better: "higher", read: (row) => row.spec.armor },
    { label: "Shield", better: "higher", read: (row) => row.spec.shield },
    { label: "Mass", better: "neutral", read: (row) => row.spec.mass },
    { label: "Rating", better: "higher", read: (row) => row.spec.rating },
    { label: "Cost eq", better: "lower", read: (row) => row.metrics.costEq ?? 0 },
    { label: "Durability", better: "higher", read: (row) => row.metrics.durability ?? 0 },
    { label: "Damage / round", better: "higher", read: (row) => row.metrics.damagePerRound ?? 0 },
    { label: "Damage / res", better: "higher", read: (row) => row.metrics.damagePerRes ?? 0 },
    { label: "Equal-cost ships", better: "higher", read: (row) => row.metrics.fleetCount ?? 0 },
    { label: "Fleet durability", better: "higher", read: (row) => row.metrics.fleetDurability ?? 0 },
  ];
  return specs.flatMap((line) => {
    const numbers = rows.map((row) => line.read(row));
    if (hideZero && numbers.every((value) => value === 0)) return [];
    const best = line.better === "neutral" ? null : line.better === "higher" ? Math.max(...numbers) : Math.min(...numbers);
    const worst = line.better === "neutral" ? null : line.better === "higher" ? Math.min(...numbers) : Math.max(...numbers);
    const base = baseline ? line.read(baseline) : null;
    return [{
      label: line.label,
      values: numbers.map((value) => ({
        text: format(value),
        delta: base === null ? "" : signed(value - base),
        best: best !== null && numbers.length > 1 && value === best,
        worst: worst !== null && numbers.length > 1 && value === worst && best !== worst,
      })),
    }];
  });
}

function format(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

function signed(value: number): string {
  if (Math.abs(value) < 0.005) return "";
  const text = format(value);
  return value > 0 ? `+${text}` : text;
}
