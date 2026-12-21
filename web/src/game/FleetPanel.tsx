import { useEffect, useState } from "react";
import type { BattlePlan, FleetState, PlayerView, ShipDesign, Waypoint, WaypointTask } from "@jason-stars/contracts";
import { GameSession } from "./GameSession";

type OwnedFleet = FleetState & { owned: true };

const TASKS: WaypointTask["kind"][] = ["none", "colonize", "remoteMine", "scrap", "transport", "merge", "layMines", "patrol", "route", "transferFleet"];

export function FleetPanel(props: {
  gameId: string;
  view: PlayerView;
  fleet: OwnedFleet;
  submitted: boolean;
  readOnly: boolean;
  onChanged: () => Promise<void>;
}) {
  const { fleet, view } = props;
  const locked = props.submitted || props.readOnly;
  const [name, setName] = useState(fleet.name);
  const [destId, setDestId] = useState(view.planets.find((planet) => planet.id !== fleet.orbiting)?.id ?? "");
  const [warp, setWarp] = useState(6);
  const [task, setTask] = useState<WaypointTask["kind"]>("none");
  const [splitQty, setSplitQty] = useState(1);
  const [ironium, setIronium] = useState(0);
  const [estimate, setEstimate] = useState<string>("");
  const [message, setMessage] = useState<string | null>(null);
  const designs = view.designs.own;
  const ships = fleet.tokens.reduce((sum, token) => sum + token.quantity, 0);
  const others = view.fleets.filter((item): item is OwnedFleet => item.owned && item.id !== fleet.id && item.x === fleet.x && item.y === fleet.y);

  useEffect(() => {
    setName(fleet.name);
    setDestId(view.planets.find((planet) => planet.id !== fleet.orbiting)?.id ?? "");
  }, [fleet.id, fleet.name, fleet.orbiting, view.planets]);

  useEffect(() => {
    let cancelled = false;
    void new GameSession(props.gameId).estimateRoute(fleet.id).then((route) => {
      if (cancelled) return;
      const legs = route.legs.map((leg, index) => {
        const risk = leg.expectedHits > 0 ? `, asteroid risk ${leg.expectedHits.toFixed(2)} hits` : "";
        const shortcut = leg.shortcut ? `, wormhole ${leg.shortcut.id} is shorter` : "";
        return `Leg ${index + 1}: ${leg.distanceLy.toFixed(1)} ly, warp ${leg.warp}, ${leg.years}y, ${leg.fuelMg} mg${risk}${shortcut}`;
      });
      setEstimate(legs.length === 0 ? "No route yet." : `${route.years} years, ${route.fuelMg} mg fuel${route.fuelOut ? ", fuel runs out" : ""}. ${legs.join(" ")}`);
    }).catch(() => {
      if (!cancelled) setEstimate("");
    });
    return () => {
      cancelled = true;
    };
  }, [props.gameId, fleet.id, fleet.waypoints, view.draft.draftVersion]);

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

  function currentWaypoint(): Waypoint {
    if (fleet.waypoints[0]) return fleet.waypoints[0];
    if (fleet.orbiting) return { target: { kind: "planet", id: fleet.orbiting }, warp: 0, task: { kind: "none" } };
    return { target: { kind: "space", x: fleet.x, y: fleet.y }, warp: 0, task: { kind: "none" } };
  }

  function addDestination() {
    const dest = view.planets.find((planet) => planet.id === destId);
    if (!dest) {
      setMessage("Choose a destination planet.");
      return;
    }
    const nextTask = taskFromKind(task, others[0]?.id, view.players.find((player) => player.num !== view.me.num)?.num ?? view.me.num);
    const waypoints = [...(fleet.waypoints.length > 0 ? fleet.waypoints : [currentWaypoint()]), {
      target: { kind: "planet" as const, id: dest.id },
      warp,
      task: nextTask,
    }];
    void run([{ op: "setWaypoints", fleetId: fleet.id, waypoints }]);
  }

  return (
    <section className="fleet-panel" aria-label="Fleet">
      <h2>{fleet.name}</h2>
      {message ? <p className="planet-error" role="alert">{message}</p> : null}
      <label>
        Name
        <input value={name} disabled={locked} onChange={(event) => setName(event.target.value)} onBlur={() => { if (name.trim() && name.trim() !== fleet.name) void run([{ op: "setFleetName", fleetId: fleet.id, name: name.trim() }]); }} />
      </label>
      <ul className="fleet-tokens">
        {fleet.tokens.map((token) => (
          <li key={token.designId}>{designName(designs, token.designId)} × {token.quantity}{token.damagedQuantity ? ` (${token.damagedQuantity} damaged)` : ""}</li>
        ))}
      </ul>
      <p>Cargo I {fleet.cargo.ironium} · B {fleet.cargo.boranium} · G {fleet.cargo.germanium} · colonists {fleet.cargo.colonists}</p>
      <p>Fuel {fleet.fuel} mg</p>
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
      {fleet.waypoints.length === 0 ? <p>No orders yet. The fleet is at {fleet.orbiting ?? `${fleet.x}, ${fleet.y}`}.</p> : (
        <ol className="planet-queue">
          {fleet.waypoints.map((waypoint, index) => (
            <li key={`${index}-${waypointLabel(waypoint, view)}`}>
              <span>{index === 0 ? "Here" : `Leg ${index}`}: {waypointLabel(waypoint, view)} · warp {String(waypoint.warp)} · {waypoint.task.kind}</span>
              {index > 0 ? (
                <button type="button" disabled={locked} onClick={() => void run([{ op: "setWaypoints", fleetId: fleet.id, waypoints: fleet.waypoints.filter((_, row) => row !== index) }])}>Remove</button>
              ) : null}
            </li>
          ))}
        </ol>
      )}
      <p className="planet-eta">{estimate}</p>
      <div className="planet-add">
        <label>
          Destination
          <select value={destId} disabled={locked} onChange={(event) => setDestId(event.target.value)}>
            {view.planets.map((planet) => <option key={planet.id} value={planet.id}>{planet.name}</option>)}
          </select>
        </label>
        <label>
          Warp
          <input type="number" min={1} max={10} value={warp} disabled={locked} onChange={(event) => setWarp(Math.max(1, Math.min(10, Number(event.target.value) || 1)))} />
        </label>
        <label>
          Task
          <select value={task} disabled={locked} onChange={(event) => setTask(event.target.value as WaypointTask["kind"])}>
            {TASKS.map((kind) => <option key={kind} value={kind}>{kind}</option>)}
          </select>
        </label>
        <button type="button" disabled={locked} onClick={addDestination}>Add destination</button>
      </div>
      <div className="planet-add">
        <label>
          Split ships
          <input type="number" min={1} value={splitQty} disabled={locked || ships < 2} onChange={(event) => setSplitQty(Math.max(1, Number(event.target.value) || 1))} />
        </label>
        <button
          type="button"
          disabled={locked || ships < 2}
          onClick={() => {
            const token = fleet.tokens.find((item) => item.quantity > splitQty) ?? fleet.tokens[0];
            if (!token) return;
            void run([{ op: "splitFleet", fleetId: fleet.id, tokens: [{ designId: token.designId, quantity: splitQty }], newFleetTempId: `tmp:split-${fleet.id}-${view.draft.draftVersion}` }]);
          }}
        >
          Split
        </button>
        <button type="button" disabled={locked || ships < 2} onClick={() => void run([{ op: "splitAll", fleetId: fleet.id, tempIdPrefix: `tmp:all-${fleet.id}-${view.draft.draftVersion}` }])}>Split all</button>
        {others[0] ? (
          <button type="button" disabled={locked} onClick={() => void run([{ op: "mergeFleets", targetFleetId: fleet.id, fleetIds: [others[0]!.id] }])}>Merge nearby fleet</button>
        ) : null}
      </div>
      {fleet.orbiting ? (
        <div className="planet-add">
          <label>
            Unload ironium
            <input type="number" value={ironium} disabled={locked} onChange={(event) => setIronium(Number(event.target.value) || 0)} />
          </label>
          <button
            type="button"
            disabled={locked}
            onClick={() => void run([{ op: "transferCargo", fleetId: fleet.id, to: { planet: fleet.orbiting! }, delta: { i: -Math.abs(ironium), b: 0, g: 0, colonists: 0, fuel: 0 } }])}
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

function taskFromKind(kind: WaypointTask["kind"], fleetId: string | undefined, playerNum: number): WaypointTask {
  if (kind === "transport") {
    return { kind, ops: { ironium: { action: "none" }, boranium: { action: "none" }, germanium: { action: "none" }, colonists: { action: "none" }, fuel: { action: "none" } } };
  }
  if (kind === "merge") return { kind, fleetId: fleetId ?? "" };
  if (kind === "layMines") return { kind, years: 1 };
  if (kind === "patrol") return { kind, rangeLy: 50, warp: 6 };
  if (kind === "transferFleet") return { kind, toPlayer: playerNum };
  return { kind };
}

function waypointLabel(waypoint: Waypoint, view: PlayerView): string {
  const target = waypoint.target;
  if (target.kind === "planet") return view.planets.find((planet) => planet.id === target.id)?.name ?? target.id;
  if (target.kind === "fleet") return target.id;
  if (target.kind === "space") return `${target.x}, ${target.y}`;
  if (target.kind === "wormhole") return `wormhole ${target.id}`;
  return "Mystery Trader";
}

function designName(designs: ShipDesign[], designId: string): string {
  return designs.find((design) => design.id === designId)?.name ?? designId;
}
