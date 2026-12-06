import { useState } from "react";
import type { BattlePlan, BattleRecord, BattleSetup, Tactic } from "@jason-stars/contracts";
import { BattleScreen } from "./BattleScreen";
import "./battle.css";

const TACTICS: Tactic[] = [
  "maximizeDamage",
  "maximizeDamageRatio",
  "maximizeNetDamage",
  "minimizeDamageToSelf",
  "disengageIfChallenged",
  "disengage",
];

export function BattleLab() {
  const [seed, setSeed] = useState(7);
  const [tactic, setTactic] = useState<Tactic>("maximizeDamage");
  const [other, setOther] = useState<Tactic>("maximizeDamageRatio");
  const [record, setRecord] = useState<BattleRecord | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function simulate(planTactic: Tactic) {
    setError(null);
    const response = await fetch("/api/battles/simulate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(setup(seed, planTactic, other)),
    });
    const body = (await response.json()) as { message?: string; record?: BattleRecord };
    if (!response.ok || !body.record) {
      setError(body.message ?? "The simulation was rejected.");
      return;
    }
    setRecord(body.record);
  }

  async function compare() {
    setError(null);
    const seeds = Array.from({ length: 25 }, (_, index) => index + 1);
    const left = await fetch("/api/battles/simulate-many", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ setup: setup(seed, tactic, other), seeds }),
    });
    const body = (await left.json()) as { message?: string; wins?: Record<string, number>; draws?: number };
    if (!left.ok) {
      setError(body.message ?? "The comparison was rejected.");
      return;
    }
    const wins = Object.entries(body.wins ?? {}).map(([player, count]) => `player ${player}: ${count}`).join(", ");
    setSummary(`25 seeds · ${wins || "no wins"} · draws ${body.draws ?? 0}`);
  }

  return (
    <div className="battle-page">
      <section className="battle-column" aria-label="Battle lab">
        <div className="battle-side">
          <h2>Battle lab</h2>
          <div className="plan-row">
            <label>
              Seed
              <input type="number" value={seed} min={0} onChange={(event) => setSeed(Number(event.target.value))} />
            </label>
            <label>
              Blue tactic
              <select value={tactic} onChange={(event) => setTactic(event.target.value as Tactic)}>
                {TACTICS.map((item) => <option key={item}>{item}</option>)}
              </select>
            </label>
            <label>
              Red tactic
              <select value={other} onChange={(event) => setOther(event.target.value as Tactic)}>
                {TACTICS.map((item) => <option key={item}>{item}</option>)}
              </select>
            </label>
            <button type="button" onClick={() => void simulate(tactic)}>Simulate</button>
            <button type="button" onClick={() => void compare()}>A/B 25 seeds</button>
          </div>
          {summary ? <p>{summary}</p> : null}
          {error ? <p role="alert">{error}</p> : null}
          <p className="later-note">Equal-cost and plan preview use the same simulate routes. The ship designer hook is not on main yet.</p>
        </div>
      </section>
      {record ? <BattleScreen key={record.configHash + record.seed + tactic} record={record} /> : null}
    </div>
  );
}

function setup(seed: number, left: Tactic, right: Tactic): BattleSetup {
  const plan = (id: string, tactic: Tactic): BattlePlan => ({
    schemaVersion: 1,
    id,
    name: tactic,
    targets: [{ class: "armed" }, { class: "any" }],
    tactic,
    attackWho: "enemies",
  });
  const cargo = { ironium: 0, boranium: 0, germanium: 0, colonists: 0 };
  return {
    schemaVersion: 1,
    seed,
    location: { kind: "deepSpace" },
    players: [
      { num: 1, name: "Blue", race: { prt: "HE", lrts: [] }, color: "#8eb6ff" },
      { num: 2, name: "Red", race: { prt: "HE", lrts: [] }, color: "#ff8e8e" },
    ],
    designs: [
      { id: "d1", owner: 1, name: "Blue Scout", hullId: "scout", slots: [{ slotIndex: 1, componentId: "quick-jump-5", count: 1 }, { slotIndex: 2, componentId: "disruptor", count: 1 }] },
      { id: "d2", owner: 2, name: "Red Scout", hullId: "scout", slots: [{ slotIndex: 1, componentId: "quick-jump-5", count: 1 }, { slotIndex: 2, componentId: "disruptor", count: 1 }] },
    ],
    fleets: [
      { id: "f1", owner: 1, fleetNum: 1, planId: "p1", cargo, tokens: [{ designId: "d1", quantity: 4, quantityDamaged: 0, damagePerShip: 0 }] },
      { id: "f2", owner: 2, fleetNum: 1, planId: "p2", cargo, tokens: [{ designId: "d2", quantity: 4, quantityDamaged: 0, damagePerShip: 0 }] },
    ],
    plans: [
      { owner: 1, plan: plan("p1", left) },
      { owner: 2, plan: plan("p2", right) },
    ],
  };
}
