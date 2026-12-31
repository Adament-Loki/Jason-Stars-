import type { AttackWho, BattlePlan, TargetClass, Tactic } from "@jason-stars/contracts";

export const TARGET_CLASSES: TargetClass[] = [
  "any",
  "armed",
  "starbase",
  "bombersFreighters",
  "unarmed",
  "fuelTransports",
  "freighters",
  "none",
];

export const TACTICS: Tactic[] = [
  "maximizeDamage",
  "maximizeDamageRatio",
  "maximizeNetDamage",
  "minimizeDamageToSelf",
  "disengage",
  "disengageIfChallenged",
];

export const ATTACK_WHO_MODES = ["enemies", "enemiesAndNeutrals", "everyone", "nobody", "players"] as const;
export type AttackWhoMode = (typeof ATTACK_WHO_MODES)[number];

const TARGET_LABEL: Record<TargetClass, string> = {
  any: "Any",
  armed: "Armed ships",
  starbase: "Starbase",
  bombersFreighters: "Bombers and freighters",
  unarmed: "Unarmed ships",
  fuelTransports: "Fuel transports",
  freighters: "Freighters",
  none: "None",
};

const TACTIC_LABEL: Record<Tactic, string> = {
  maximizeDamage: "Maximize damage",
  maximizeDamageRatio: "Maximize damage ratio",
  maximizeNetDamage: "Maximize net damage",
  minimizeDamageToSelf: "Minimize damage to self",
  disengage: "Disengage",
  disengageIfChallenged: "Disengage if challenged",
};

const ATTACK_WHO_LABEL: Record<AttackWhoMode, string> = {
  enemies: "Enemies",
  enemiesAndNeutrals: "Enemies and neutrals",
  everyone: "Everyone",
  nobody: "Nobody",
  players: "Selected players",
};

export function targetLabel(value: TargetClass): string {
  return TARGET_LABEL[value];
}

export function tacticLabel(value: Tactic): string {
  return TACTIC_LABEL[value];
}

export function attackWhoLabel(value: AttackWhoMode): string {
  return ATTACK_WHO_LABEL[value];
}

export function primaryTarget(plan: BattlePlan): TargetClass {
  return plan.targets[0]?.class ?? "any";
}

export function secondaryTarget(plan: BattlePlan): TargetClass {
  if (primaryTarget(plan) === "none") return "none";
  return plan.targets[1]?.class ?? "none";
}

export function attackWhoMode(attackWho: AttackWho): AttackWhoMode {
  return typeof attackWho === "string" ? attackWho : "players";
}

export function attackWhoPlayers(attackWho: AttackWho): number[] {
  return typeof attackWho === "string" ? [] : [...attackWho.players];
}

/** Rebuild the first two target selectors. Extra selectors stay when the secondary target is not None. */
export function withPlanTargets(plan: BattlePlan, primary: TargetClass, secondary: TargetClass): BattlePlan {
  const first = { ...(plan.targets[0] ?? {}), class: primary };
  if (primary === "none" || secondary === "none") return { ...plan, targets: [first] };
  const second = { ...(plan.targets[1] ?? {}), class: secondary };
  return { ...plan, targets: [first, second, ...plan.targets.slice(2)] };
}

export function withAttackWho(plan: BattlePlan, mode: AttackWhoMode, players: number[]): BattlePlan {
  if (mode !== "players") return { ...plan, attackWho: mode };
  return { ...plan, attackWho: { players: [...players] } };
}
