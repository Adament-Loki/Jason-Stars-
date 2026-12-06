import { useEffect, useState } from "react";
import type { BattlePlan, BattleRecord } from "@jason-stars/contracts";
import { ApiError } from "../api";
import { BattleScreen } from "./BattleScreen";
import "./battle.css";

type BattleListItem = { id: string; seed: number; endReason: string; roundsFought: number; players: string[] };

export function BattlePage() {
  const [battles, setBattles] = useState<BattleListItem[]>([]);
  const [record, setRecord] = useState<BattleRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [plans, setPlans] = useState<BattlePlan[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/battles")
      .then(async (response) => {
        if (!response.ok) throw new ApiError("The battle list is unavailable.");
        return response.json() as Promise<{ battles: BattleListItem[] }>;
      })
      .then(async (body) => {
        if (cancelled) return;
        setBattles(body.battles);
        const first = body.battles[0];
        if (!first) return;
        const detail = await fetch(`/api/battles/${first.id}`);
        if (!detail.ok) throw new ApiError("That battle could not be loaded.");
        const payload = (await detail.json()) as { record: BattleRecord };
        if (!cancelled) setRecord(payload.record);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : "The battle list is unavailable.");
      });
    fetch("/api/battle-plans/1")
      .then(async (response) => {
        if (!response.ok) return;
        const body = (await response.json()) as { plans: BattlePlan[] };
        if (!cancelled) setPlans(body.plans);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  async function openBattle(id: string) {
    setError(null);
    const detail = await fetch(`/api/battles/${id}`);
    if (!detail.ok) {
      setError("That battle could not be loaded.");
      return;
    }
    const payload = (await detail.json()) as { record: BattleRecord };
    setRecord(payload.record);
  }

  return (
    <div className="battle-page">
      <div className="battle-column">
        <label>
          Recorded battle
          <select aria-label="Recorded battle" value={battles.find((battle) => battle.seed === record?.seed)?.id ?? battles[0]?.id ?? ""} onChange={(event) => void openBattle(event.target.value)}>
            {battles.map((battle) => (
              <option key={battle.id} value={battle.id}>
                {battle.id} · {battle.players.join(" vs ")} · {battle.endReason}
              </option>
            ))}
          </select>
        </label>
        {error ? <p role="alert">{error}</p> : null}
      </div>
      {record ? <BattleScreen key={record.seed + record.configHash} record={record} /> : null}
      <section className="battle-column" aria-label="Battle plans">
        <div className="battle-side">
          <h2>Plans</h2>
          <p>Built-in templates for player 1. Later fields stay stored and disabled.</p>
          <ul className="battle-log">
            {plans.map((plan) => (
              <li key={plan.id}>{plan.name} · {plan.tactic} · {plan.targets.map((target) => target.class ?? "any").join(", ")}</li>
            ))}
          </ul>
          <p className="later-note">Slot rules, hold fire, avoid, formations, and escort are coming later.</p>
          <PlanEditor plans={plans} onSaved={setPlans} />
        </div>
      </section>
    </div>
  );
}

function PlanEditor({ plans, onSaved }: { plans: BattlePlan[]; onSaved: (plans: BattlePlan[]) => void }) {
  const [id, setId] = useState(plans[0]?.id ?? "default");
  const plan = plans.find((item) => item.id === id) ?? plans[0];
  const [tactic, setTactic] = useState(plan?.tactic ?? "maximizeDamageRatio");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (plan) setTactic(plan.tactic);
  }, [plan]);

  async function save() {
    if (!plan) return;
    const next = { ...plan, tactic };
    const response = await fetch(`/api/battle-plans/1/${plan.id}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(next),
    });
    const body = (await response.json()) as { message?: string; plans?: BattlePlan[] };
    if (!response.ok || !body.plans) {
      setMessage(body.message ?? "The plan was rejected.");
      return;
    }
    onSaved(body.plans);
    setMessage("Saved.");
  }

  if (!plan) return null;
  return (
    <div className="plan-row">
      <label>
        Edit
        <select value={plan.id} onChange={(event) => setId(event.target.value)}>
          {plans.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <label>
        Tactic
        <select value={tactic} onChange={(event) => setTactic(event.target.value as BattlePlan["tactic"])}>
          {["maximizeDamageRatio", "maximizeDamage", "maximizeNetDamage", "minimizeDamageToSelf", "disengageIfChallenged", "disengage"].map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </label>
      <button type="button" onClick={() => void save()}>Save plan</button>
      {message ? <p>{message}</p> : null}
    </div>
  );
}
