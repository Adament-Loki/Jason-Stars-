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
  const [localPlans, setLocalPlans] = useState<BattlePlan[]>([]);
  const [committedIds, setCommittedIds] = useState<ReadonlySet<string>>(new Set());
  const plans = [
    ...props.view.me.battlePlans,
    ...localPlans.filter((plan) => !props.view.me.battlePlans.some((item) => item.id === plan.id)),
  ];
  const [selectedId, setSelectedId] = useState(plans[0]?.id ?? "");
  const selected = plans.find((plan) => plan.id === selectedId) ?? plans[0] ?? null;
  const [name, setName] = useState(selected?.name ?? "");
  const [tactic, setTactic] = useState<Tactic>(selected?.tactic ?? "maximizeDamage");
  const [primary, setPrimary] = useState<TargetClass>(selected ? primaryTarget(selected) : "any");
  const [secondary, setSecondary] = useState<TargetClass>(selected ? secondaryTarget(selected) : "none");
  const [who, setWho] = useState<AttackWhoMode>(selected ? attackWhoMode(selected.attackWho) : "enemies");
  const [whoPlayers, setWhoPlayers] = useState<number[]>(selected ? attackWhoPlayers(selected.attackWho) : []);
  const [message, setMessage] = useState<string | null>(null);
  const localSelected = Boolean(selected && localPlans.some((plan) => plan.id === selected.id));
  const readOnly = props.submitted || Boolean(selected?.builtIn);

  useEffect(() => {
    let cancelled = false;
    void new GameSession(props.gameId).view(false).then((view) => {
      if (!cancelled) setCommittedIds(new Set(view.me.battlePlans.map((plan) => plan.id)));
    }).catch(() => {
      if (!cancelled) setCommittedIds(new Set());
    });
    return () => {
      cancelled = true;
    };
  }, [props.gameId, props.view]);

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
        return false;
      }
      await props.onChanged();
      return true;
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Could not save those orders.");
      return false;
    }
  }

  function editedPlan(): BattlePlan | null {
    if (!selected) return null;
    const players = who === "players" && whoPlayers.length === 0
      ? props.view.players.filter((player) => player.num !== props.view.me.num).slice(0, 1).map((player) => player.num)
      : whoPlayers;
    return withAttackWho(
      withPlanTargets({ ...selected, name: name.trim() || selected.name, tactic }, primary, secondary),
      who,
      players,
    );
  }

  function save() {
    if (!selected || readOnly) return;
    const next = editedPlan();
    if (!next) return;
    if (localSelected) {
      void run([{ op: "createBattlePlan", plan: next }]).then((saved) => {
        if (saved) setLocalPlans((current) => current.filter((plan) => plan.id !== selected.id));
      });
      return;
    }
    if (!committedIds.has(selected.id)) {
      setMessage("That copied plan is already in this draft. Submit the turn before editing it again.");
      return;
    }
    void run([{ op: "updateBattlePlan", plan: next }]);
  }

  function copyPlan() {
    if (!selected || props.submitted) return;
    const copy: BattlePlan = {
      ...selected,
      id: `custom-${plans.length + 1}-${selected.id}`,
      name: `${selected.name} copy`,
      builtIn: false,
      isDefault: false,
      targets: selected.targets.map((target) => ({ ...target })),
    };
    setLocalPlans((current) => [...current, copy]);
    setSelectedId(copy.id);
  }

  function deletePlan() {
    if (!selected || readOnly) return;
    if (localSelected) {
      setLocalPlans((current) => current.filter((plan) => plan.id !== selected.id));
      setSelectedId(props.view.me.battlePlans[0]?.id ?? "");
      return;
    }
    if (!committedIds.has(selected.id)) {
      setMessage("That copied plan is already in this draft. Submit the turn before deleting it.");
      return;
    }
    void run([{ op: "deleteBattlePlan", planId: selected.id }]);
  }

  return (
    <section className="game-reports battle-plans" aria-label="Battle plans">
      <h2>Battle plans</h2>
      <p className="game-screen-hint">F6 opens this screen. Built-in plans are read-only. Copy a plan, edit it, then Save plan.</p>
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
              <button type="button" disabled={props.submitted} onClick={copyPlan}>Copy plan</button>
              <button type="button" disabled={readOnly} onClick={deletePlan}>Delete plan</button>
            </div>
          </div>
        ) : <p>No battle plans.</p>}
      </div>
    </section>
  );
}
