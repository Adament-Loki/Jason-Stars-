import type { BattlePlan, OwnSelector, PlanPatch, Tactic, TargetClass, TargetSelector } from "@jason-stars/contracts";

export type TokenProfile = {
  designId: string;
  hullId: string;
  hullType: string;
  has: ReadonlySet<string>;
};

export function matchesOwn(selector: OwnSelector, token: TokenProfile): boolean {
  if (selector.designId && !selector.designId.includes(token.designId)) return false;
  if (selector.hullId && !selector.hullId.includes(token.hullId)) return false;
  if (selector.hullType && !selector.hullType.includes(token.hullType)) return false;
  if (selector.has && !selector.has.every((trait) => token.has.has(trait))) return false;
  return true;
}

export function resolveTokenPlan(plan: BattlePlan, token: TokenProfile, armed: boolean): BattlePlan {
  const next: BattlePlan = {
    ...plan,
    targets: plan.targets.map((target) => ({ ...target })),
  };
  for (const override of plan.tokenOverrides ?? []) {
    if (!matchesOwn(override.match, token)) continue;
    if (override.patch) applyPatch(next, override.patch);
    break;
  }
  if (!armed) {
    next.tactic = "disengage";
    next.targets = [{ class: "none" }];
  }
  return next;
}

function applyPatch(plan: BattlePlan, patch: PlanPatch): void {
  if (patch.targets) plan.targets = patch.targets;
  if (patch.tactic) plan.tactic = patch.tactic;
  if (patch.fireMode) plan.fireMode = patch.fireMode;
  if (patch.range) plan.range = patch.range;
  if (patch.retreat) plan.retreat = patch.retreat;
}

export function matchesTarget(
  selector: TargetSelector,
  token: {
    hullType: string;
    hullId: string;
    designId: string;
    sizeRank: number | null;
    armed: boolean;
    hasBombs: boolean;
    cargoCapacity: number;
    shieldPool: number;
    shieldMax: number;
    damage: number;
    player: number;
    has: ReadonlySet<string>;
    cost: number;
    sideAverageCost: number;
    screenFraction: number;
  },
): boolean {
  if (selector.class === "none") return false;
  if (selector.class === "starbase" && token.hullType !== "Starbase" && token.hullType !== "OrbitalFort") return false;
  if (selector.class === "armed" && !token.armed) return false;
  if (selector.class === "unarmed" && (token.armed || token.hullType === "Bomber" || token.hasBombs)) return false;
  if (selector.class === "fuelTransports" && (token.armed || token.hullType !== "FuelTransport")) return false;
  if (
    selector.class === "freighters" &&
    (token.armed || token.hullType === "Bomber" || token.hullType === "FuelTransport" || token.cargoCapacity <= 0)
  ) {
    return false;
  }
  if (selector.class === "bombersFreighters") {
    const freighterLike =
      token.hullType === "Bomber" ||
      token.hasBombs ||
      token.hullType === "Freighter" ||
      token.hullType === "MultiPurposeFreighter" ||
      token.cargoCapacity > 0;
    if (token.armed || !freighterLike) return false;
  }
  if (selector.class === "any" || selector.class === undefined) {
    /* any token that passed the other fields */
  }
  if (selector.hullType && !selector.hullType.includes(token.hullType)) return false;
  if (selector.hullId && !selector.hullId.includes(token.hullId)) return false;
  if (selector.designId && !selector.designId.includes(token.designId)) return false;
  if (selector.sizeRank?.min !== undefined && (token.sizeRank ?? 0) < selector.sizeRank.min) return false;
  if (selector.sizeRank?.max !== undefined && (token.sizeRank ?? 0) > selector.sizeRank.max) return false;
  if (selector.has && !selector.has.every((trait) => token.has.has(trait))) return false;
  if (selector.player && !selector.player.includes(token.player)) return false;
  if (selector.damaged === true && token.damage <= 0) return false;
  if (selector.damaged === false && token.damage > 0) return false;
  if (selector.role) {
    const roles = new Set<string>();
    if (token.cost < token.screenFraction * token.sideAverageCost) roles.add("screen");
    if (token.sizeRank === 5) roles.add("capital");
    if (token.armed && token.sizeRank !== null && token.sizeRank >= 1 && token.sizeRank <= 3) roles.add("escort");
    if (token.hullType === "Bomber" || token.hasBombs) roles.add("bomber");
    if (token.cargoCapacity > 0 && !token.armed) roles.add("freighter");
    if (!selector.role.some((role) => roles.has(role))) return false;
  }
  return true;
}

export function tacticOf(plan: BattlePlan): Tactic {
  return plan.tactic;
}

export function validatePlan(plan: BattlePlan, limits: { maxTargets: number; boardWidth: number }): string[] {
  const errors: string[] = [];
  if (plan.targets.length > limits.maxTargets) errors.push("too many targets");
  const noneAt = plan.targets.findIndex((selector) => selector.class === "none");
  if (noneAt >= 0 && noneAt < plan.targets.length - 1) errors.push("selectors after none");
  if (plan.range?.stance === "exact") {
    if (plan.range.distance === undefined) errors.push("exact range needs a distance");
    else if (plan.range.distance > limits.boardWidth - 1) errors.push("exact range is off the board");
  }
  return errors;
}

export type LegacyPlan = {
  primary: TargetClass;
  secondary?: TargetClass;
  tactic: Tactic;
  attackWho: BattlePlan["attackWho"];
  dumpCargo?: boolean;
};

export function fromLegacy(form: LegacyPlan, id = "legacy", name = "Legacy"): BattlePlan {
  const targets: TargetSelector[] = [{ class: form.primary }];
  if (form.secondary && form.secondary !== "none") targets.push({ class: form.secondary });
  return {
    schemaVersion: 1,
    id,
    name,
    targets,
    tactic: form.tactic,
    attackWho: form.attackWho,
    ...(form.dumpCargo !== undefined ? { dumpCargo: form.dumpCargo } : {}),
  };
}

export function toLegacy(plan: BattlePlan): LegacyPlan {
  const primary = plan.targets[0]?.class ?? "any";
  const secondary = plan.targets[1]?.class;
  return {
    primary,
    ...(secondary ? { secondary } : { secondary: "none" }),
    tactic: plan.tactic,
    attackWho: plan.attackWho,
    ...(plan.dumpCargo !== undefined ? { dumpCargo: plan.dumpCargo } : {}),
  };
}
