import { useEffect, useState } from "react";
import type { BattlePlan, DesignSummary, FleetState, PlayerView, WaypointTask } from "@jason-stars/contracts";
import { fetchDesigns, fetchHulls, type HullCard } from "../designer/api";
import { PartIcon } from "../research/icon";
import { GameSession } from "./GameSession";
import {
  type TransportAction,
  CARGO_KINDS,
  CARGO_LABEL,
  DEFAULT_LAY_MINES_YEARS,
  DEFAULT_PATROL_RANGE_LY,
  DEFAULT_PATROL_WARP,
  TASK_KINDS,
  TASK_LABEL,
  TRANSPORT_ACTION_LABEL,
  TRANSPORT_ACTIONS,
  cargoBarPercent,
  cargoUsed,
  designLabel,
  emptyTransportOps,
  fleetCapacities,
  fleetPlaceLabel,
  legEstimateText,
  removeWaypointAt,
  routeSummaryText,
  taskFromKind,
  taskLabel,
  transferDelta,
  warpLabel,
  waypointTargetLabel,
  type CargoKind,
  type RouteLegEstimate,
} from "./fleet-info";
import { fleetHereWaypoint } from "./waypoints";

type OwnedFleet = FleetState & { owned: true };

export function FleetPanel(props: {
  gameId: string;
  view: PlayerView;
  fleet: OwnedFleet;
  submitted: boolean;
  readOnly: boolean;
  warp: number;
  selectedWaypoint: number | null;
  onWarpChange: (warp: number) => void;
  onSelectWaypoint: (index: number | null) => void;
  onChanged: () => Promise<void>;
}) {
  const { fleet, view } = props;
  const locked = props.submitted || props.readOnly;
  const [name, setName] = useState(fleet.name);
  const [destId, setDestId] = useState(view.planets.find((planet) => planet.id !== fleet.orbiting)?.id ?? "");
  const warp = props.warp;
  const [task, setTask] = useState<WaypointTask["kind"]>("none");
  const [splitDesignId, setSplitDesignId] = useState(fleet.tokens[0]?.designId ?? "");
  const [splitQty, setSplitQty] = useState(1);
  const [transferKind, setTransferKind] = useState<CargoKind>("ironium");
  const [transferAmount, setTransferAmount] = useState(0);
  const [transferDirection, setTransferDirection] = useState<"load" | "unload">("unload");
  const [transferTo, setTransferTo] = useState(fleet.orbiting ? `planet:${fleet.orbiting}` : "");
  const [layYears, setLayYears] = useState<number | "indefinite">(DEFAULT_LAY_MINES_YEARS);
  const [patrolRange, setPatrolRange] = useState<number | "any">(DEFAULT_PATROL_RANGE_LY);
  const [patrolWarp, setPatrolWarp] = useState(DEFAULT_PATROL_WARP);
  const [mergeFleetId, setMergeFleetId] = useState("");
  const [giveTo, setGiveTo] = useState(view.players.find((player) => player.num !== view.me.num)?.num ?? view.me.num);
  const [transport, setTransport] = useState(emptyTransportOps);
  const [route, setRoute] = useState<{ years: number; fuelMg: number; fuelOut: boolean; legs: RouteLegEstimate[] } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [hulls, setHulls] = useState<HullCard[]>([]);
  const [designSpecs, setDesignSpecs] = useState<DesignSummary[]>([]);
  const designs = view.designs.own;
  const ships = fleet.tokens.reduce((sum, token) => sum + token.quantity, 0);
  const others = view.fleets.filter((item): item is OwnedFleet => item.owned && item.id !== fleet.id && item.x === fleet.x && item.y === fleet.y);
  const capacities = fleetCapacities(fleet.tokens, designSpecs);
  const cargoAmount = cargoUsed(fleet.cargo);

  useEffect(() => {
    setName(fleet.name);
    setDestId(view.planets.find((planet) => planet.id !== fleet.orbiting)?.id ?? "");
    setSplitDesignId(fleet.tokens[0]?.designId ?? "");
    setTransferTo(fleet.orbiting ? `planet:${fleet.orbiting}` : others[0] ? `fleet:${others[0].id}` : "");
    setMergeFleetId(others[0]?.id ?? "");
  }, [fleet.id, fleet.name, fleet.orbiting, fleet.tokens, view.planets]);

  useEffect(() => {
    let cancelled = false;
    void new GameSession(props.gameId).estimateRoute(fleet.id).then((next) => {
      if (!cancelled) setRoute(next);
    }).catch(() => {
      if (!cancelled) setRoute(null);
    });
    return () => {
      cancelled = true;
    };
  }, [props.gameId, fleet.id, fleet.waypoints, view.draft.draftVersion]);

  useEffect(() => {
    let cancelled = false;
    const base = `/api/games/${encodeURIComponent(props.gameId)}/designs`;
    void Promise.all([fetchHulls(base), fetchDesigns("ship", base)]).then(([nextHulls, nextDesigns]) => {
      if (cancelled) return;
      setHulls(nextHulls);
      setDesignSpecs(nextDesigns);
    }).catch(() => {
      if (cancelled) return;
      setHulls([]);
      setDesignSpecs([]);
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

  function currentTask(): WaypointTask {
    return taskFromKind(task, {
      fleetId: mergeFleetId || others[0]?.id,
      playerNum: giveTo,
      layYears,
      patrolRange,
      patrolWarp,
      transport,
    });
  }

  function addDestination() {
    const dest = view.planets.find((planet) => planet.id === destId);
    if (!dest) {
      setMessage("Choose a destination planet.");
      return;
    }
    const waypoints = [...(fleet.waypoints.length > 0 ? fleet.waypoints : [fleetHereWaypoint(fleet)]), {
      target: { kind: "planet" as const, id: dest.id },
      warp,
      task: currentTask(),
    }];
    void run([{ op: "setWaypoints", fleetId: fleet.id, waypoints }]);
  }

  function transferTarget(): { planet?: string; fleet?: string } | null {
    if (transferTo.startsWith("planet:")) return { planet: transferTo.slice("planet:".length) };
    if (transferTo.startsWith("fleet:")) return { fleet: transferTo.slice("fleet:".length) };
    return null;
  }

  const splitToken = fleet.tokens.find((token) => token.designId === splitDesignId) ?? fleet.tokens[0];

  return (
    <section className="fleet-panel" aria-label="Fleet">
      <h2>{fleet.name}</h2>
      {message ? <p className="planet-error" role="alert">{message}</p> : null}
      <p>{fleetPlaceLabel(view, fleet)}</p>
      <label>
        Name
        <input value={name} disabled={locked} onChange={(event) => setName(event.target.value)} onBlur={() => { if (name.trim() && name.trim() !== fleet.name) void run([{ op: "setFleetName", fleetId: fleet.id, name: name.trim() }]); }} />
      </label>
      <ul className="fleet-tokens">
        {fleet.tokens.map((token) => {
          const design = designs.find((item) => item.id === token.designId);
          return (
            <li key={token.designId}>
              <PartIcon image={hulls.find((hull) => hull.id === design?.hullId)?.image} size="sm" />
              {designLabel(designs, token.designId)} × {token.quantity}{token.damagedQuantity ? ` (${token.damagedQuantity} damaged)` : ""}
            </li>
          );
        })}
      </ul>
      <div className="fleet-cargo" aria-label="Cargo and fuel">
        {CARGO_KINDS.map((kind) => {
          const amount = kind === "fuel" ? fleet.fuel : fleet.cargo[kind];
          const capacity = kind === "fuel" ? capacities?.fuel ?? null : capacities?.cargo ?? null;
          const fill = cargoBarPercent(kind === "fuel" ? amount : cargoAmount, capacity);
          const unit = kind === "fuel" ? "mg" : kind === "colonists" ? "" : "kT";
          const readout = capacity != null ? `${amount} / ${capacity}${unit ? ` ${unit}` : ""}` : `${amount}${unit ? ` ${unit}` : ""}`;
          return (
            <div key={kind} className="fleet-cargo-row">
              <span>{CARGO_LABEL[kind]}</span>
              <div className="fleet-cargo-track" aria-hidden={fill == null}>
                {fill != null ? <span className="fleet-cargo-fill" style={{ width: `${fill}%` }} /> : null}
              </div>
              <span>{readout}</span>
            </div>
          );
        })}
      </div>
      <label>
        Battle plan
        <select value={fleet.battlePlanId} disabled={locked} onChange={(event) => void run([{ op: "setFleetBattlePlan", fleetId: fleet.id, planId: event.target.value }])}>
          {view.me.battlePlans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
        </select>
      </label>
      <label className="planet-check">
        <input type="checkbox" checked={fleet.repeatOrders} disabled={locked} onChange={(event) => void run([{ op: "setRepeatOrders", fleetId: fleet.id, value: event.target.checked }])} />
        Repeat orders
      </label>
      <h3>Waypoints</h3>
      {fleet.waypoints.length === 0 ? <p>No orders yet. {fleetPlaceLabel(view, fleet)}.</p> : (
        <ol className="planet-queue">
          {fleet.waypoints.map((waypoint, index) => {
            const selected = props.selectedWaypoint === index;
            const leg = index > 0 ? route?.legs[index - 1] : undefined;
            const estimate = legEstimateText(leg);
            return (
              <li key={`${index}-${waypointTargetLabel(view, waypoint)}`} className={selected ? "fleet-waypoint-selected" : undefined}>
                <button
                  type="button"
                  className="fleet-waypoint"
                  aria-pressed={selected}
                  onClick={() => props.onSelectWaypoint(index)}
                >
                  <span>
                    {index === 0 ? "Here" : `Leg ${index}`}: {waypointTargetLabel(view, waypoint)} · warp {warpLabel(waypoint.warp)} · {taskLabel(waypoint.task)}
                    {estimate ? ` · ${estimate}` : ""}
                  </span>
                </button>
                {index > 0 ? (
                  <button type="button" disabled={locked} onClick={() => void run([{ op: "setWaypoints", fleetId: fleet.id, waypoints: removeWaypointAt(fleet.waypoints, index) }])}>Remove</button>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
      <p className="planet-eta">{routeSummaryText(route)}</p>
      <div className="planet-add">
        <label>
          Destination
          <select value={destId} disabled={locked} onChange={(event) => setDestId(event.target.value)}>
            {view.planets.map((planet) => <option key={planet.id} value={planet.id}>{planet.name}</option>)}
          </select>
        </label>
        <label>
          Warp
          <input type="number" min={1} max={10} value={warp} disabled={locked} onChange={(event) => props.onWarpChange(Math.max(1, Math.min(10, Number(event.target.value) || 1)))} />
        </label>
        <label>
          Task
          <select aria-label="Task" value={task} disabled={locked} onChange={(event) => setTask(event.target.value as WaypointTask["kind"])}>
            {TASK_KINDS.map((kind) => <option key={kind} value={kind}>{TASK_LABEL[kind]}</option>)}
          </select>
        </label>
        {task === "layMines" ? (
          <label>
            Mine years
            <input
              type="number"
              min={1}
              value={layYears === "indefinite" ? DEFAULT_LAY_MINES_YEARS : layYears}
              disabled={locked || layYears === "indefinite"}
              onChange={(event) => setLayYears(Math.max(1, Number(event.target.value) || DEFAULT_LAY_MINES_YEARS))}
            />
            <span className="planet-check">
              <input type="checkbox" checked={layYears === "indefinite"} disabled={locked} onChange={(event) => setLayYears(event.target.checked ? "indefinite" : DEFAULT_LAY_MINES_YEARS)} />
              Indefinite
            </span>
          </label>
        ) : null}
        {task === "patrol" ? (
          <>
            <label>
              Patrol range
              <input
                type="number"
                min={1}
                value={patrolRange === "any" ? DEFAULT_PATROL_RANGE_LY : patrolRange}
                disabled={locked || patrolRange === "any"}
                onChange={(event) => setPatrolRange(Math.max(1, Number(event.target.value) || DEFAULT_PATROL_RANGE_LY))}
              />
            </label>
            <label className="planet-check">
              <input type="checkbox" checked={patrolRange === "any"} disabled={locked} onChange={(event) => setPatrolRange(event.target.checked ? "any" : DEFAULT_PATROL_RANGE_LY)} />
              Any range
            </label>
            <label>
              Patrol warp
              <input type="number" min={1} max={10} value={patrolWarp} disabled={locked} onChange={(event) => setPatrolWarp(Math.max(1, Math.min(10, Number(event.target.value) || DEFAULT_PATROL_WARP)))} />
            </label>
          </>
        ) : null}
        {task === "merge" ? (
          <label>
            Merge with
            <select aria-label="Merge with" value={mergeFleetId} disabled={locked} onChange={(event) => setMergeFleetId(event.target.value)}>
              {others.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
        ) : null}
        {task === "transferFleet" ? (
          <label>
            Give to
            <select aria-label="Give to" value={giveTo} disabled={locked} onChange={(event) => setGiveTo(Number(event.target.value))}>
              {view.players.filter((player) => player.num !== view.me.num).map((player) => <option key={player.num} value={player.num}>{player.name}</option>)}
            </select>
          </label>
        ) : null}
        {task === "transport" ? (
          <div className="fleet-transport">
            {CARGO_KINDS.map((kind) => (
              <label key={kind}>
                {CARGO_LABEL[kind]}
                <select
                  aria-label={`${CARGO_LABEL[kind]} transport`}
                  value={transport[kind].action}
                  disabled={locked}
                  onChange={(event) => setTransport((current) => ({ ...current, [kind]: { ...current[kind], action: event.target.value as TransportAction } }))}
                >
                  {TRANSPORT_ACTIONS.map((action) => <option key={action} value={action}>{TRANSPORT_ACTION_LABEL[action]}</option>)}
                </select>
                {transport[kind].action === "loadAmount" || transport[kind].action === "unloadAmount" || transport[kind].action === "fillPercent" || transport[kind].action === "waitPercent" || transport[kind].action === "setAmountTo" || transport[kind].action === "setWaypointTo" ? (
                  <input
                    type="number"
                    aria-label={`${CARGO_LABEL[kind]} amount`}
                    value={transport[kind].amount ?? 0}
                    disabled={locked}
                    onChange={(event) => setTransport((current) => ({ ...current, [kind]: { action: current[kind].action, amount: Number(event.target.value) || 0 } }))}
                  />
                ) : null}
              </label>
            ))}
          </div>
        ) : null}
        <button type="button" disabled={locked} onClick={addDestination}>Add destination</button>
      </div>
      <div className="planet-add">
        <label>
          Split design
          <select aria-label="Split design" value={splitToken?.designId ?? ""} disabled={locked || ships < 2} onChange={(event) => setSplitDesignId(event.target.value)}>
            {fleet.tokens.map((token) => <option key={token.designId} value={token.designId}>{designLabel(designs, token.designId)}</option>)}
          </select>
        </label>
        <label>
          Split ships
          <input type="number" min={1} value={splitQty} disabled={locked || ships < 2} onChange={(event) => setSplitQty(Math.max(1, Number(event.target.value) || 1))} />
        </label>
        <button
          type="button"
          disabled={locked || ships < 2 || !splitToken || splitToken.quantity < splitQty || ships - splitQty < 1}
          onClick={() => {
            if (!splitToken) return;
            void run([{ op: "splitFleet", fleetId: fleet.id, tokens: [{ designId: splitToken.designId, quantity: splitQty }], newFleetTempId: `tmp:split-${fleet.id}-${view.draft.draftVersion}` }]);
          }}
        >
          Split
        </button>
        <button type="button" disabled={locked || ships < 2} onClick={() => void run([{ op: "splitAll", fleetId: fleet.id, tempIdPrefix: `tmp:all-${fleet.id}-${view.draft.draftVersion}` }])}>Split all</button>
        {others[0] ? (
          <button type="button" disabled={locked} onClick={() => void run([{ op: "mergeFleets", targetFleetId: fleet.id, fleetIds: [others[0]!.id] }])}>Merge nearby fleet</button>
        ) : null}
      </div>
      {fleet.orbiting || others.length > 0 ? (
        <div className="planet-add">
          <label>
            Transfer to
            <select aria-label="Transfer to" value={transferTo} disabled={locked} onChange={(event) => setTransferTo(event.target.value)}>
              {fleet.orbiting ? <option value={`planet:${fleet.orbiting}`}>{view.planets.find((planet) => planet.id === fleet.orbiting)?.name ?? "Planet"}</option> : null}
              {others.map((item) => <option key={item.id} value={`fleet:${item.id}`}>{item.name}</option>)}
            </select>
          </label>
          <label>
            Cargo
            <select aria-label="Cargo" value={transferKind} disabled={locked} onChange={(event) => setTransferKind(event.target.value as CargoKind)}>
              {CARGO_KINDS.map((kind) => <option key={kind} value={kind}>{CARGO_LABEL[kind]}</option>)}
            </select>
          </label>
          <label>
            Direction
            <select aria-label="Direction" value={transferDirection} disabled={locked} onChange={(event) => setTransferDirection(event.target.value as "load" | "unload")}>
              <option value="unload">Unload</option>
              <option value="load">Load</option>
            </select>
          </label>
          <label>
            Amount
            <input aria-label="Amount" type="number" min={0} value={transferAmount} disabled={locked} onChange={(event) => setTransferAmount(Math.max(0, Number(event.target.value) || 0))} />
          </label>
          <button
            type="button"
            disabled={locked || transferAmount <= 0 || !transferTarget()}
            onClick={() => {
              const to = transferTarget();
              if (!to) return;
              void run([{ op: "transferCargo", fleetId: fleet.id, to, delta: transferDelta(transferKind, transferAmount, transferDirection) }]);
            }}
          >
            Transfer cargo
          </button>
        </div>
      ) : null}
    </section>
  );
}

export function BattlePlanEditor(props: {
  gameId: string;
  plans: BattlePlan[];
  submitted: boolean;
  onChanged: () => Promise<void>;
}) {
  const [selectedId, setSelectedId] = useState(props.plans[0]?.id ?? "");
  const selected = props.plans.find((plan) => plan.id === selectedId) ?? props.plans[0] ?? null;
  const [name, setName] = useState(selected?.name ?? "");
  const [tactic, setTactic] = useState(selected?.tactic ?? "maximizeDamage");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setName(selected?.name ?? "");
    setTactic(selected?.tactic ?? "maximizeDamage");
  }, [selected?.id, selected?.name, selected?.tactic]);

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

  return (
    <section className="game-reports" aria-label="Battle plans">
      <h2>Battle plans</h2>
      {message ? <p className="planet-error" role="alert">{message}</p> : null}
      <label>
        Plan
        <select value={selected?.id ?? ""} onChange={(event) => setSelectedId(event.target.value)}>
          {props.plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
        </select>
      </label>
      {selected ? (
        <>
          <label>
            Name
            <input value={name} disabled={props.submitted || selected.builtIn} onChange={(event) => setName(event.target.value)} />
          </label>
          <label>
            Tactic
            <select value={tactic} disabled={props.submitted || selected.builtIn} onChange={(event) => setTactic(event.target.value as BattlePlan["tactic"])}>
              <option value="maximizeDamage">Maximize damage</option>
              <option value="maximizeDamageRatio">Maximize damage ratio</option>
              <option value="maximizeNetDamage">Maximize net damage</option>
              <option value="minimizeDamageToSelf">Minimize damage to self</option>
              <option value="disengage">Disengage</option>
              <option value="disengageIfChallenged">Disengage if challenged</option>
            </select>
          </label>
          <button
            type="button"
            disabled={props.submitted || selected.builtIn}
            onClick={() => void run([{ op: "updateBattlePlan", plan: { ...selected, name: name.trim() || selected.name, tactic } }])}
          >
            Save plan
          </button>
          <button
            type="button"
            disabled={props.submitted}
            onClick={() => void run([{
              op: "createBattlePlan",
              plan: { ...selected, id: `custom-${props.plans.length + 1}-${selected.id}`, name: `${selected.name} copy`, builtIn: false, isDefault: false },
            }])}
          >
            Copy plan
          </button>
          <button type="button" disabled={props.submitted || selected.builtIn} onClick={() => void run([{ op: "deleteBattlePlan", planId: selected.id }])}>Delete plan</button>
        </>
      ) : <p>No battle plans.</p>}
    </section>
  );
}
