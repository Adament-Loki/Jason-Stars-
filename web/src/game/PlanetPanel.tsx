import { useEffect, useState } from "react";
import type { PlanetState, PlayerView, ProductionTemplate, QueueItem, ShipDesign } from "@jason-stars/contracts";
import { GameSession } from "./GameSession";

type OwnedPlanet = PlanetState & { owned: true };

const ADDABLE: { kind: QueueItem["kind"]; label: string }[] = [
  { kind: "mines", label: "Mines" },
  { kind: "factories", label: "Factories" },
  { kind: "defenses", label: "Defenses" },
  { kind: "alchemy", label: "Alchemy" },
  { kind: "terraform", label: "Terraform" },
  { kind: "scanner", label: "Scanner" },
  { kind: "autoMines", label: "Auto mines" },
  { kind: "autoFactories", label: "Auto factories" },
  { kind: "autoDefenses", label: "Auto defenses" },
  { kind: "autoAlchemy", label: "Auto alchemy" },
  { kind: "autoMaxTerraform", label: "Auto max terraform" },
  { kind: "autoMinTerraform", label: "Auto min terraform" },
  { kind: "autoPackets", label: "Auto packets" },
  { kind: "ship", label: "Ship" },
  { kind: "starbase", label: "Starbase" },
  { kind: "packet", label: "Packet" },
];

export function PlanetPanel(props: {
  gameId: string;
  view: PlayerView;
  planet: OwnedPlanet;
  submitted: boolean;
  onChanged: () => Promise<void>;
}) {
  const { planet, view } = props;
  const derived = readDerived(view);
  const stats = derived.planets[planet.id];
  const hab = derived.habForMe[planet.id];
  const [kind, setKind] = useState<QueueItem["kind"]>("mines");
  const [quantity, setQuantity] = useState(1);
  const [designId, setDesignId] = useState(view.designs.own.find((design) => design.kind === "ship")?.id ?? "");
  const [templateName, setTemplateName] = useState("");
  const [eta, setEta] = useState<string>("");
  const [message, setMessage] = useState<string | null>(null);
  const [leftover, setLeftover] = useState(planet.leftoverToResearch);
  const designs = view.designs.own;

  useEffect(() => {
    setLeftover(planet.leftoverToResearch);
  }, [planet.id, planet.leftoverToResearch]);

  useEffect(() => {
    let cancelled = false;
    void new GameSession(props.gameId).estimateProduction(planet.id).then((estimate) => {
      if (cancelled) return;
      setEta(estimate.blocked ? `Blocked: ${estimate.reason ?? "unknown"}` : `${estimate.years} year${estimate.years === 1 ? "" : "s"}`);
    }).catch(() => {
      if (!cancelled) setEta("");
    });
    return () => {
      cancelled = true;
    };
  }, [props.gameId, planet.id, planet.queue, view.draft.draftVersion]);

  async function run(ops: Parameters<GameSession["appendOps"]>[0]) {
    setMessage(null);
    try {
      const result = await new GameSession(props.gameId).appendOps(ops);
      if (result.rejected.length > 0) {
        setMessage(result.rejected[0]?.messages[0]?.message ?? "That order was rejected.");
        return;
      }
      await props.onChanged();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Could not save those orders.");
    }
  }

  async function saveQueue(items: QueueItem[]) {
    await run([{ op: "setQueue", planetId: planet.id, items }]);
  }

  function addItem() {
    const item = makeItem(kind, quantity, designId, designs);
    if (!item) {
      setMessage("Choose a design for that queue item.");
      return;
    }
    void saveQueue([...planet.queue, item]);
  }

  return (
    <section className="planet-panel" aria-label="Planet">
      <h2>{planet.name}</h2>
      <dl className="planet-stats">
        <div><dt>Hab</dt><dd>{hab === undefined ? "—" : `${hab}%`}</dd></div>
        <div><dt>Gravity</dt><dd>{planet.env.grav}</dd></div>
        <div><dt>Temperature</dt><dd>{planet.env.temp}</dd></div>
        <div><dt>Radiation</dt><dd>{planet.env.rad}</dd></div>
        <div><dt>Ironium</dt><dd>{planet.surface.ironium} kT · {planet.conc.ironium}%</dd></div>
        <div><dt>Boranium</dt><dd>{planet.surface.boranium} kT · {planet.conc.boranium}%</dd></div>
        <div><dt>Germanium</dt><dd>{planet.surface.germanium} kT · {planet.conc.germanium}%</dd></div>
        <div><dt>Population</dt><dd>{planet.population.toLocaleString()}{stats ? ` / ${stats.maxPop.toLocaleString()}` : ""}</dd></div>
        <div><dt>Resources</dt><dd>{stats ? stats.resources : "—"}</dd></div>
        <div><dt>Mines</dt><dd>{planet.mines}</dd></div>
        <div><dt>Factories</dt><dd>{planet.factories}</dd></div>
        <div><dt>Defenses</dt><dd>{planet.defenses}</dd></div>
        <div><dt>Starbase</dt><dd>{starbaseLabel(planet, designs)}</dd></div>
      </dl>
      <p className="planet-eta">Queue ETA: {eta || "—"}</p>
      {message ? <p className="planet-error" role="alert">{message}</p> : null}
      <label className="planet-check">
        <input
          type="checkbox"
          checked={leftover}
          disabled={props.submitted}
          onChange={(event) => {
            const value = event.target.checked;
            setLeftover(value);
            void run([{ op: "setLeftoverToResearch", planetId: planet.id, value }]);
          }}
        />
        Leftover to research
      </label>
      <h3>Production queue</h3>
      {planet.queue.length === 0 ? <p>The queue is empty.</p> : (
        <ol className="planet-queue">
          {planet.queue.map((item, index) => (
            <li key={`${item.kind}-${index}`}>
              <span>{queueLabel(item, designs)}</span>
              <input
                type="number"
                min={1}
                value={item.kind === "starbase" ? 1 : item.quantity}
                disabled={props.submitted || item.kind === "starbase"}
                aria-label={`Quantity for ${queueLabel(item, designs)}`}
                onChange={(event) => {
                  const next = planet.queue.map((row, rowIndex) => rowIndex === index ? withQuantity(row, Number(event.target.value)) : row);
                  void saveQueue(next);
                }}
              />
              <button type="button" disabled={props.submitted || index === 0} onClick={() => void saveQueue(move(planet.queue, index, -1))}>Up</button>
              <button type="button" disabled={props.submitted || index === planet.queue.length - 1} onClick={() => void saveQueue(move(planet.queue, index, 1))}>Down</button>
              <button type="button" disabled={props.submitted} onClick={() => void saveQueue(planet.queue.filter((_, rowIndex) => rowIndex !== index))}>Remove</button>
            </li>
          ))}
        </ol>
      )}
      <div className="planet-add">
        <label>
          Add
          <select value={kind} disabled={props.submitted} onChange={(event) => setKind(event.target.value as QueueItem["kind"])}>
            {ADDABLE.map((item) => <option key={item.kind} value={item.kind}>{item.label}</option>)}
          </select>
        </label>
        {kind === "ship" || kind === "starbase" ? (
          <label>
            Design
            <select value={designId} disabled={props.submitted} onChange={(event) => setDesignId(event.target.value)}>
              {designs.filter((design) => design.kind === (kind === "starbase" ? "starbase" : "ship")).map((design) => (
                <option key={design.id} value={design.id}>{design.name}</option>
              ))}
            </select>
          </label>
        ) : null}
        <label>
          Quantity
          <input type="number" min={1} value={kind === "starbase" ? 1 : quantity} disabled={props.submitted || kind === "starbase"} onChange={(event) => setQuantity(Math.max(1, Number(event.target.value) || 1))} />
        </label>
        <button type="button" disabled={props.submitted} onClick={addItem}>Add to queue</button>
      </div>
      <div className="planet-templates">
        <h3>Templates</h3>
        <label>
          Name
          <input value={templateName} disabled={props.submitted} onChange={(event) => setTemplateName(event.target.value)} />
        </label>
        <button
          type="button"
          disabled={props.submitted || templateName.trim() === ""}
          onClick={() => void run([{
            op: "saveQueueTemplate",
            template: { id: `tpl-${planet.id}-${derived.templates.length + 1}`, name: templateName.trim(), items: planet.queue },
          }])}
        >
          Save template
        </button>
        {derived.templates.length === 0 ? <p>No templates yet.</p> : (
          <ul>
            {derived.templates.map((template) => (
              <li key={template.id}>
                <span>{template.name}</span>
                <button type="button" disabled={props.submitted} onClick={() => void run([{ op: "applyQueueTemplate", planetIds: [planet.id], templateId: template.id }])}>Apply</button>
                <button type="button" disabled={props.submitted} onClick={() => void run([{ op: "deleteQueueTemplate", id: template.id }])}>Delete</button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function readDerived(view: PlayerView): {
  habForMe: Record<string, number>;
  planets: Record<string, { resources: number; maxPop: number }>;
  templates: ProductionTemplate[];
} {
  const derived = view.derived ?? {};
  return {
    habForMe: isRecord(derived.habForMe) ? derived.habForMe as Record<string, number> : {},
    planets: isRecord(derived.planets) ? derived.planets as Record<string, { resources: number; maxPop: number }> : {},
    templates: Array.isArray(derived.productionTemplates) ? derived.productionTemplates as ProductionTemplate[] : [],
  };
}

function makeItem(kind: QueueItem["kind"], quantity: number, designId: string, designs: ShipDesign[]): QueueItem | null {
  if (kind === "ship") {
    if (!designs.some((design) => design.id === designId && design.kind === "ship")) return null;
    return { kind, designId, quantity };
  }
  if (kind === "starbase") {
    const id = designs.some((design) => design.id === designId && design.kind === "starbase")
      ? designId
      : designs.find((design) => design.kind === "starbase")?.id;
    if (!id) return null;
    return { kind, designId: id, quantity: 1 };
  }
  if (kind === "packet") return { kind, mix: "mixed", quantity };
  return { kind, quantity };
}

function withQuantity(item: QueueItem, quantity: number): QueueItem {
  const next = Math.max(1, Math.floor(quantity) || 1);
  if (item.kind === "starbase") return { ...item, quantity: 1 };
  return { ...item, quantity: next };
}

function move(items: QueueItem[], index: number, delta: number): QueueItem[] {
  const next = [...items];
  const target = index + delta;
  const current = next[index];
  const swap = next[target];
  if (!current || !swap) return items;
  next[index] = swap;
  next[target] = current;
  return next;
}

function queueLabel(item: QueueItem, designs: ShipDesign[]): string {
  if (item.kind === "ship" || item.kind === "starbase") {
    const design = designs.find((row) => row.id === item.designId);
    return `${item.kind} ${design?.name ?? item.designId} × ${item.quantity}`;
  }
  if (item.kind === "packet") return `packet ${item.mix} × ${item.quantity}`;
  return `${item.kind} × ${item.quantity}`;
}

function starbaseLabel(planet: OwnedPlanet, designs: ShipDesign[]): string {
  if (!planet.starbase) return "None";
  const design = designs.find((row) => row.id === planet.starbase?.designId);
  return `${design?.name ?? planet.starbase.designId} · ${planet.starbase.damage}% damage`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
