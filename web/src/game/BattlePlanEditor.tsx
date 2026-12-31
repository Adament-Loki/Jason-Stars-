import { useEffect, useState } from "react";
import type { BattlePlan, PlayerView, TargetClass, Tactic } from "@jason-stars/contracts";
import { GameSession } from "./GameSession";
import {
  ATTACK_WHO_MODES,
  TACTICS,
  TARGET_CLASSES,
  attackWhoLabel,
  attackWhoMode,
  attackWhoPlayers,
  primaryTarget,
  secondaryTarget,
  tacticLabel,
  targetLabel,
  withAttackWho,
  withPlanTargets,
  type AttackWhoMode,
} from "./battle-plan-labels";

export function BattlePlanEditor(props: {
  gameId: string;
  view: PlayerView;
  submitted: boolean;
  onChanged: () => Promise<void>;
}) {
  const plans = props.view.me.battlePlans;
  const [selectedId, setSelectedId] = useState(plans[0]?.id ?? "");
  const selected = plans.find((plan) => plan.id === selectedId) ?? plans[0] ?? null;
  const [name, setName] = useState(selected?.name ?? "");
  const [tactic, setTactic] = useState<Tactic>(selected?.tactic ?? "maximizeDamage");
  const [primary, setPrimary] = useState<TargetClass>(selected ? primaryTarget(selected) : "any");
  const [secondary, setSecondary] = useState<TargetClass>(selected ? secondaryTarget(selected) : "none");
  const [who, setWho] = useState<AttackWhoMode>(selected ? attackWhoMode(selected.attackWho) : "enemies");
  const [whoPlayers, setWhoPlayers] = useState<number[]>(selected ? attackWhoPlayers(selected.attackWho) : []);
  const [message, setMessage] = useState<string | null>(null);
  const readOnly = props.submitted || Boolean(selected?.builtIn);

  useEffect(() => {
    setName(selected?.name ?? "");
    setTactic(selected?.tactic ?? "maximizeDamage");
    setPrimary(selected ? primaryTarget(selected) : "any");
    setSecondary(selected ? secondaryTarget(selected) : "none");
    setWho(selected ? attackWhoMode(selected.attackWho) : "enemies");
    setWhoPlayers(selected ? attackWhoPlayers(selected.attackWho) : []);
  }, [selected]);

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

  function save() {
    if (!selected || readOnly) return;
    const players = who === "players" && whoPlayers.length === 0
      ? props.view.players.filter((player) => player.num !== props.view.me.num).slice(0, 1).map((player) => player.num)
      : whoPlayers;
    const next = withAttackWho(
      withPlanTargets({ ...selected, name: name.trim() || selected.name, tactic }, primary, secondary),
      who,
      players,
    );
    void run([{ op: "updateBattlePlan", plan: next }]);
  }

  return (
    <section className="game-reports battle-plans" aria-label="Battle plans">
      <h2>Battle plans</h2>
      <p className="game-screen-hint">F6 opens this screen. Built-in plans are read-only. Copy a plan to edit it.</p>
      {message ? <p className="planet-error" role="alert">{message}</p> : null}
      <div className="battle-plan-layout">
        <ul className="battle-plan-list" aria-label="Plan list">
          {plans.map((plan) => (
            <li key={plan.id}>
              <button
                type="button"
                className={plan.id === selected?.id ? "battle-plan-choice battle-plan-choice-selected" : "battle-plan-choice"}
                aria-pressed={plan.id === selected?.id}
                onClick={() => setSelectedId(plan.id)}
              >
                <span>{plan.name}</span>
                {plan.builtIn ? <span className="battle-plan-badge">Built-in</span> : null}
              </button>
            </li>
          ))}
        </ul>
        {selected ? (
          <div className="battle-plan-detail">
            {selected.builtIn ? <p className="battle-plan-readonly">Built-in · read-only</p> : null}
            <label>
              Name
              <input value={name} disabled={readOnly} onChange={(event) => setName(event.target.value)} />
            </label>
            <label>
              Primary target
              <select
                aria-label="Primary target"
                value={primary}
                disabled={readOnly}
                onChange={(event) => {
                  const next = event.target.value as TargetClass;
                  setPrimary(next);
                  if (next === "none") setSecondary("none");
                }}
              >
                {TARGET_CLASSES.map((value) => <option key={value} value={value}>{targetLabel(value)}</option>)}
              </select>
            </label>
            <label>
              Secondary target
              <select
                aria-label="Secondary target"
                value={secondary}
                disabled={readOnly || primary === "none"}
                onChange={(event) => setSecondary(event.target.value as TargetClass)}
              >
                {TARGET_CLASSES.map((value) => <option key={value} value={value}>{targetLabel(value)}</option>)}
              </select>
            </label>
            <label>
              Attack who
              <select
                aria-label="Attack who"
                value={who}
                disabled={readOnly}
                onChange={(event) => setWho(event.target.value as AttackWhoMode)}
              >
                {ATTACK_WHO_MODES.map((value) => <option key={value} value={value}>{attackWhoLabel(value)}</option>)}
              </select>
            </label>
            {who === "players" ? (
              <fieldset className="battle-plan-players" disabled={readOnly}>
                <legend>Players to attack</legend>
                {props.view.players.filter((player) => player.num !== props.view.me.num).map((player) => (
                  <label key={player.num} className="planet-check">
                    <input
                      type="checkbox"
                      checked={whoPlayers.includes(player.num)}
                      onChange={(event) => {
                        setWhoPlayers((current) => event.target.checked
                          ? [...current, player.num]
                          : current.filter((num) => num !== player.num));
                      }}
                    />
                    {player.name}
                  </label>
                ))}
              </fieldset>
            ) : null}
            <label>
              Tactic
              <select aria-label="Tactic" value={tactic} disabled={readOnly} onChange={(event) => setTactic(event.target.value as Tactic)}>
                {TACTICS.map((value) => <option key={value} value={value}>{tacticLabel(value)}</option>)}
              </select>
            </label>
            <div className="battle-plan-actions">
              <button type="button" disabled={readOnly} onClick={save}>Save plan</button>
              <button
                type="button"
                disabled={props.submitted}
                onClick={() => void run([{
                  op: "createBattlePlan",
                  plan: {
                    ...selected,
                    id: `custom-${plans.length + 1}-${selected.id}`,
                    name: `${selected.name} copy`,
                    builtIn: false,
                    isDefault: false,
                  },
                }])}
              >
                Copy plan
              </button>
              <button type="button" disabled={readOnly} onClick={() => void run([{ op: "deleteBattlePlan", planId: selected.id }])}>Delete plan</button>
            </div>
          </div>
        ) : <p>No battle plans.</p>}
      </div>
    </section>
  );
}
