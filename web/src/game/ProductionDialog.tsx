import { useEffect, useState } from "react";
import type { PlanetState, PlayerView, QueueItem } from "@jason-stars/contracts";
import { fetchHulls, type HullCard } from "../designer/api";
import { PartIcon } from "../research/icon";
import { GameSession } from "./GameSession";
import {
  BUILDABLE,
  makeQueueItem,
  moveQueueItem,
  productionTemplates,
  queueEtaText,
  queueLabel,
  withQueueQuantity,
} from "./production";

type OwnedPlanet = PlanetState & { owned: true };

const ADD_QUANTITY_MIN = 1;

export function ProductionDialog(props: {
  gameId: string;
  view: PlayerView;
  planet: OwnedPlanet;
  submitted: boolean;
  onChanged: () => Promise<void>;
  onClose: () => void;
}) {
  const { planet, view } = props;
  const designs = view.designs.own;
  const templates = productionTemplates(view);
  const [quantity, setQuantity] = useState(ADD_QUANTITY_MIN);
  const [templateId, setTemplateId] = useState("");
  const [templateName, setTemplateName] = useState("");
  const [eta, setEta] = useState<string>(queueEtaText(planet.queue.length, null));
  const [message, setMessage] = useState<string | null>(null);
  const [leftover, setLeftover] = useState(planet.leftoverToResearch);
  const [hulls, setHulls] = useState<HullCard[]>([]);

  useEffect(() => {
    setLeftover(planet.leftoverToResearch);
  }, [planet.id, planet.leftoverToResearch]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      props.onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [props.onClose]);

  useEffect(() => {
    let cancelled = false;
    void new GameSession(props.gameId).estimateProduction(planet.id).then((estimate) => {
      if (!cancelled) setEta(queueEtaText(planet.queue.length, estimate));
    }).catch(() => {
      if (!cancelled) setEta(queueEtaText(planet.queue.length, null));
    });
    return () => {
      cancelled = true;
    };
  }, [props.gameId, planet.id, planet.queue, view.draft.draftVersion]);

  useEffect(() => {
    let cancelled = false;
    void fetchHulls(`/api/games/${encodeURIComponent(props.gameId)}/designs`).then((rows) => {
      if (!cancelled) setHulls(rows);
    }).catch(() => {
      if (!cancelled) setHulls([]);
    });
    return () => {
      cancelled = true;
    };
  }, [props.gameId]);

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

  function addItem(kind: QueueItem["kind"], designId = "") {
    const item = makeQueueItem(kind, quantity, designId, designs);
    if (!item) {
      setMessage("Choose a design for that queue item.");
      return;
    }
    void saveQueue([...planet.queue, item]);
  }

  return (
    <div className="production-dialog" role="dialog" aria-label="Production" aria-modal="true">
      <header className="production-dialog-head">
        <h2>Production · {planet.name}</h2>
        <button type="button" onClick={props.onClose}>Close</button>
      </header>
      {message ? <p className="planet-error" role="alert">{message}</p> : null}
      <div className="production-dialog-body">
        <section aria-label="Buildable items">
          <h3>Build</h3>
          <label className="production-add-qty">
            Quantity
            <input
              type="number"
              min={ADD_QUANTITY_MIN}
              value={quantity}
              disabled={props.submitted}
              onChange={(event) => setQuantity(Math.max(ADD_QUANTITY_MIN, Number(event.target.value) || ADD_QUANTITY_MIN))}
            />
          </label>
          <ul className="production-build-list">
            {BUILDABLE.map((item) => (
              <li key={item.kind}>
                <button type="button" disabled={props.submitted} onClick={() => addItem(item.kind)}>{item.label}</button>
              </li>
            ))}
            {designs.filter((design) => design.kind === "ship").map((design) => (
              <li key={design.id}>
                <button type="button" disabled={props.submitted} onClick={() => addItem("ship", design.id)}>
                  <PartIcon image={hulls.find((hull) => hull.id === design.hullId)?.image} size="sm" />
                  {design.name}
                </button>
              </li>
            ))}
            {designs.filter((design) => design.kind === "starbase").map((design) => (
              <li key={design.id}>
                <button type="button" disabled={props.submitted} onClick={() => addItem("starbase", design.id)}>
                  <PartIcon image={hulls.find((hull) => hull.id === design.hullId)?.image} size="sm" />
                  {design.name}
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section aria-label="Production queue">
          <h3>Queue</h3>
          <p className="planet-eta">{eta}</p>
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
          {planet.queue.length === 0 ? <p>The queue is empty.</p> : (
            <ol className="planet-queue">
              {planet.queue.map((item, index) => (
                <li key={`${item.kind}-${index}`}>
                  <span>{queueLabel(item, designs)}</span>
                  <button
                    type="button"
                    aria-label={`Decrease ${queueLabel(item, designs)}`}
                    disabled={props.submitted || item.kind === "starbase" || item.quantity <= 1}
                    onClick={() => void saveQueue(planet.queue.map((row, rowIndex) => rowIndex === index ? withQueueQuantity(row, row.quantity - 1) : row))}
                  >−</button>
                  <input
                    type="number"
                    min={1}
                    value={item.kind === "starbase" ? 1 : item.quantity}
                    disabled={props.submitted || item.kind === "starbase"}
                    aria-label={`Quantity for ${queueLabel(item, designs)}`}
                    onChange={(event) => {
                      const next = planet.queue.map((row, rowIndex) => rowIndex === index ? withQueueQuantity(row, Number(event.target.value)) : row);
                      void saveQueue(next);
                    }}
                  />
                  <button
                    type="button"
                    aria-label={`Increase ${queueLabel(item, designs)}`}
                    disabled={props.submitted || item.kind === "starbase"}
                    onClick={() => void saveQueue(planet.queue.map((row, rowIndex) => rowIndex === index ? withQueueQuantity(row, row.quantity + 1) : row))}
                  >+</button>
                  <button type="button" disabled={props.submitted || index === 0} onClick={() => void saveQueue(moveQueueItem(planet.queue, index, -1))}>Up</button>
                  <button type="button" disabled={props.submitted || index === planet.queue.length - 1} onClick={() => void saveQueue(moveQueueItem(planet.queue, index, 1))}>Down</button>
                  <button type="button" disabled={props.submitted} onClick={() => void saveQueue(planet.queue.filter((_, rowIndex) => rowIndex !== index))}>Remove</button>
                </li>
              ))}
            </ol>
          )}
          <div className="production-templates">
            <label>
              Template
              <select aria-label="Template" value={templateId} disabled={props.submitted} onChange={(event) => setTemplateId(event.target.value)}>
                <option value="">Choose a template</option>
                {templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
              </select>
            </label>
            <button
              type="button"
              disabled={props.submitted || templateId === ""}
              onClick={() => void run([{ op: "applyQueueTemplate", planetIds: [planet.id], templateId }])}
            >Apply template</button>
            <button
              type="button"
              disabled={props.submitted || templateId === ""}
              onClick={() => void run([{ op: "deleteQueueTemplate", id: templateId }]).then(() => setTemplateId(""))}
            >Delete template</button>
            <label>
              Template name
              <input aria-label="Template name" value={templateName} disabled={props.submitted} onChange={(event) => setTemplateName(event.target.value)} />
            </label>
            <button
              type="button"
              disabled={props.submitted || templateName.trim() === ""}
              onClick={() => void run([{
                op: "saveQueueTemplate",
                template: { id: `tpl-${planet.id}-${templates.length + 1}`, name: templateName.trim(), items: planet.queue },
              }])}
            >Save template</button>
          </div>
        </section>
      </div>
    </div>
  );
}
