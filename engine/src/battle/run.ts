/**
 * Battle runner. Movement order, hostility, and weapon application follow craig-stars (MIT).
 * Copyright (c) 2022 sirgwain. https://github.com/sirgwain/craig-stars
 */
import type {
  BattleConfig,
  BattleEvent,
  BattlePlan,
  BattleRecord,
  BattleSetup,
  BattleSetupFleet,
  Cargo,
  Point,
  RetreatCondition,
  Tactic,
} from "@jason-stars/contracts";
import { battleBanner, ionicShieldsPerShip } from "../events/nebula.js";
import { createRng } from "../rng.js";
import { shuffle } from "../shuffle.js";
import { resolveConfig } from "./config.js";
import { buildDesign, starsMq, type BuiltDesign, type DesignCatalog } from "./design-stats.js";
import { buildHostility, relationBetween, type Hostility } from "./hostility.js";
import {
  applyArmorDamage,
  attractiveness,
  beamDamageAtDistance,
  chebyshev,
  getMovesForRound,
  torpedoAccuracy,
} from "./math.js";
import { matchesTarget, resolveTokenPlan } from "./plans.js";
import { canonicalJson, hash32 } from "./seed.js";
import { anchorsFor } from "./start-positions.js";

type Live = {
  id: number;
  player: number;
  fleetId: string;
  fleetNum: number;
  design: BuiltDesign;
  x: number;
  y: number;
  quantity: number;
  quantityDamaged: number;
  damage: number;
  shieldPool: number;
  shieldMax: number;
  movementQb: number;
  mass: number;
  cargo: Cargo;
  plan: BattlePlan;
  tactic: Tactic;
  tieIndex: number;
  movesMade: number;
  gone: "none" | "destroyed" | "retreated";
  challenged: boolean;
  startQuantity: number;
  silencedTorpedoes: BuiltDesign["weaponSlots"];
};

type Slot = {
  token: Live;
  slotIndex: number;
  kind: "beam" | "torpedo";
  power: number;
  count: number;
  rangeS: number;
  rangeB: number;
  initiative: number;
  accuracy: number;
  gatling: boolean;
  sapper: boolean;
  capital: boolean;
};

type Stack = {
  fleet: BattleSetupFleet;
  token: BattleSetupFleet["tokens"][number];
  armed: boolean;
  cost: number;
};

export function wouldFight(
  setup: BattleSetup,
  config?: Partial<BattleConfig>,
  catalog?: DesignCatalog,
): { fight: boolean; hostility: Record<string, number[]> } {
  const resolved = resolveConfig(config);
  const { fight, hostility } = hostilityFor(setup, resolved, catalog);
  return { fight, hostility: mapHostility(hostility) };
}

export function runBattle(
  setup: BattleSetup,
  config?: Partial<BattleConfig>,
  catalog?: DesignCatalog,
): BattleRecord {
  if (!catalog) throw new Error("runBattle needs a design catalog");
  const cfg = resolveConfig(config);
  const players = [...setup.players].sort((a, b) => a.num - b.num);
  const fleets = [...setup.fleets].sort((a, b) => a.owner - b.owner || a.fleetNum - b.fleetNum || a.id.localeCompare(b.id));
  const built = new Map<string, BuiltDesign>();
  for (const design of [...setup.designs].sort((a, b) => a.owner - b.owner || a.id.localeCompare(b.id))) {
    const race = players.find((player) => player.num === design.owner)?.race ?? { prt: "HE", lrts: [] };
    built.set(design.id, buildDesign(design, race, catalog, cfg));
  }
  const planFor = (owner: number, planId: string): BattlePlan => {
    const found = setup.plans.find((entry) => entry.owner === owner && entry.plan.id === planId)?.plan;
    if (!found) throw new Error(`Missing plan ${planId} for player ${owner}`);
    return found;
  };

  const starbaseDesign = setup.starbase ? built.get(setup.starbase.designId) : undefined;
  const starbasePlanId = setup.starbase?.planId ?? "starbase";
  const orders = fleets.map((fleet) => ({
    owner: fleet.owner,
    armed: fleet.tokens.some((token) => built.get(token.designId)?.hasWeapons),
    starbase: false,
    plan: planFor(fleet.owner, fleet.planId),
  }));
  if (setup.starbase && starbaseDesign) {
    orders.push({
      owner: setup.starbase.owner,
      armed: starbaseDesign.hasWeapons,
      starbase: true,
      plan: planFor(setup.starbase.owner, starbasePlanId),
    });
  }
  const { fight, hostility } = buildHostility({
    players: players.map((player) => player.num),
    relations: setup.relations,
    fleets: orders,
    starbaseCanInitiate: cfg.starbase.canInitiate,
  });

  const participants = new Set<number>();
  if (fight) {
    for (const [owner, targets] of hostility) {
      if (targets.size > 0) {
        participants.add(owner);
        for (const target of targets) participants.add(target);
      }
    }
  }

  const presentFleets = fleets.filter((fleet) => participants.has(fleet.owner));
  const admission = fight ? admit(presentFleets, built, cfg) : { fleets: [], excluded: [] };
  let adoptedFrom: string | undefined;
  let starbasePlan = setup.starbase ? planFor(setup.starbase.owner, starbasePlanId) : undefined;
  if (setup.starbase && cfg.starbase.adoptOwnerFleetPlan) {
    const own = admission.fleets
      .filter((fleet) => fleet.owner === setup.starbase?.owner)
      .map((fleet) => ({
        fleet,
        cost: fleet.tokens.reduce((sum, token) => sum + stackCost(built.get(token.designId), token.quantity), 0),
      }))
      .sort((a, b) => b.cost - a.cost || a.fleet.fleetNum - b.fleet.fleetNum || a.fleet.id.localeCompare(b.fleet.id));
    const chosen = own[0];
    if (chosen) {
      starbasePlan = planFor(chosen.fleet.owner, chosen.fleet.planId);
      adoptedFrom = chosen.fleet.id;
    }
  }

  const anchorOf = new Map<number, Point>();
  const formation = anchorsFor(Math.max(1, participants.size), cfg.board.width, cfg.board.height);
  [...participants].sort((a, b) => a - b).forEach((num, index) => {
    anchorOf.set(num, formation[index] ?? formation[0] ?? [0, 0]);
  });

  const rng = createRng(setup.seed >>> 0);
  const shieldFactor = setup.environment?.shieldFactor ?? 1;
  const lives: Live[] = [];
  let nextId = 1;
  const dampener = Math.max(
    0,
    ...admission.fleets.flatMap((fleet) => fleet.tokens.map((token) => built.get(token.designId)?.reduceMovement ?? 0)),
    starbaseDesign?.reduceMovement ?? 0,
  );
  for (const fleet of admission.fleets) {
    const capacity = fleet.tokens.reduce((sum, token) => sum + (built.get(token.designId)?.cargoCapacity ?? 0) * token.quantity, 0);
    for (const token of [...fleet.tokens].sort((a, b) => a.designId.localeCompare(b.designId))) {
      const design = built.get(token.designId);
      if (!design || token.quantity <= 0) continue;
      const fraction = capacity > 0 ? (design.cargoCapacity * token.quantity) / capacity : 0;
      const cargo = scaleCargo(fleet.cargo, fraction);
      const cargoMass = cargo.ironium + cargo.boranium + cargo.germanium + cargo.colonists;
      const dump = planFor(fleet.owner, fleet.planId).dumpCargo === true;
      const mass = design.mass + (dump ? 0 : cargoMass);
      const movementQb = battleMovement(design, mass, dump, dampener, cfg);
      const anchor = anchorOf.get(fleet.owner) ?? [0, 0];
      const quiet = setup.environment?.torpedoesDisabled ? silenceTorpedoes(design) : { design, silenced: [] };
      const has = traitSet(quiet.design);
      const plan = resolveTokenPlan(
        planFor(fleet.owner, fleet.planId),
        { designId: quiet.design.designId, hullId: quiet.design.hullId, hullType: quiet.design.hullType, has },
        quiet.design.hasWeapons,
      );
      lives.push(makeLive(nextId, fleet.owner, fleet.id, fleet.fleetNum, quiet.design, anchor, token, movementQb, mass, cargo, plan, shieldFactor, quiet.silenced));
      nextId += 1;
    }
  }
  if (setup.starbase && starbaseDesign && starbasePlan && participants.has(setup.starbase.owner)) {
    const anchor = anchorOf.get(setup.starbase.owner) ?? [0, 0];
    const quietBase = setup.environment?.torpedoesDisabled ? silenceTorpedoes(starbaseDesign) : { design: starbaseDesign, silenced: [] };
    const has = traitSet(quietBase.design);
    const plan = resolveTokenPlan(
      starbasePlan,
      { designId: quietBase.design.designId, hullId: quietBase.design.hullId, hullType: quietBase.design.hullType, has },
      quietBase.design.hasWeapons,
    );
    lives.push(
      makeLive(
        nextId,
        setup.starbase.owner,
        `starbase-${setup.starbase.owner}`,
        0,
        quietBase.design,
        anchor,
        { quantity: 1, quantityDamaged: 0, damagePerShip: 0 },
        0,
        starbaseDesign.mass,
        { ironium: 0, boranium: 0, germanium: 0, colonists: 0 },
        plan,
        shieldFactor,
        quietBase.silenced,
      ),
    );
  }

  const order = lives.map((token) => token.id);
  shuffle(order, rng);
  order.forEach((id, index) => {
    const token = lives.find((item) => item.id === id);
    if (token) token.tieIndex = index;
  });

  const eventsByRound: { round: number; events: BattleEvent[] }[] = [];
  let seq = 1;
  let endReason: BattleRecord["result"]["endReason"] = fight ? "roundLimit" : "noHostility";
  let roundsFought = 0;
  const disengageMoves = Math.ceil(cfg.movement.disengageMovesS * cfg.scale.movement);
  const firedOn = new Set<number>();
  const recordDecisions = setup.options?.recordDecisions === true;
  let loggedLater = false;

  if (fight) {
    for (let round = 1; round <= cfg.rounds.max; round += 1) {
      if (round > 1) {
        for (const token of [...lives].sort((a, b) => a.id - b.id)) {
          if (token.gone !== "none" || token.shieldPool <= 0 || token.design.regenPerRound <= 0) continue;
          const amount = token.shieldMax * token.design.regenPerRound;
          token.shieldPool = Math.min(token.shieldMax, token.shieldPool + amount);
          push(eventsByRound, round, { seq: seq++, type: "shieldRegen", token: token.id, amount });
        }
      }
      if (!stillHostile(lives, hostility)) {
        endReason = "noHostility";
        break;
      }
      roundsFought = round;
      const roundEvents: BattleEvent[] = [];
      if (recordDecisions && !loggedLater && lives.some((token) => hasLaterFields(token.plan))) {
        const token = lives.find((item) => hasLaterFields(item.plan));
        if (token) {
          roundEvents.push({
            seq: seq++,
            type: "decision",
            token: token.id,
            chosenTarget: token.id,
            selectorIndex: 0,
            reason: "later fields stored and ignored",
          });
        }
        loggedLater = true;
      }
      for (const token of lives) {
        if (token.gone !== "none" || token.design.isStarbase) continue;
        const nextTactic = nextMovementTactic(token, lives, hostility, setup, round, cfg);
        if (nextTactic && nextTactic !== token.tactic) {
          roundEvents.push({
            seq: seq++,
            type: "tacticChange",
            token: token.id,
            from: token.tactic,
            to: nextTactic,
            reason: "retreat",
          });
          token.tactic = nextTactic;
        }
      }
      const variances = new Map<number, number>();
      for (const token of [...lives].sort((a, b) => a.id - b.id)) {
        const swing = (rng() * 2 - 1) * cfg.movement.massVariance;
        variances.set(token.id, token.mass * (1 + swing));
      }
      const moving = lives.filter((token) => token.gone === "none" && !token.design.isStarbase && token.movementQb >= 2);
      const moves = new Map(moving.map((token) => [token.id, getMovesForRound(Math.round(token.movementQb) - 2, round - 1)]));
      const maxMoves = Math.max(0, ...[...moves.values(), 0]);
      const byMass = [...moving].sort((a, b) => (variances.get(b.id) ?? 0) - (variances.get(a.id) ?? 0) || a.id - b.id);
      for (let gate = maxMoves; gate >= 1; gate -= 1) {
        for (const token of byMass) {
          if ((moves.get(token.id) ?? 0) < gate || token.gone !== "none") continue;
          if (token.tactic === "disengage" && token.movesMade >= disengageMoves) {
            token.gone = "retreated";
            roundEvents.push({ seq: seq++, type: "retreated", token: token.id });
            continue;
          }
          const next = chooseStep(token, lives, hostility, cfg, rng);
          if (!next || (next[0] === token.x && next[1] === token.y)) continue;
          const from: Point = [token.x, token.y];
          token.x = next[0];
          token.y = next[1];
          token.movesMade += 1;
          roundEvents.push({ seq: seq++, type: "move", token: token.id, from, to: [token.x, token.y] });
        }
      }
      if (!stillHostile(lives, hostility)) {
        eventsByRound.push({ round, events: roundEvents });
        endReason = "noHostility";
        break;
      }
      firedOn.clear();
      const slots = weaponSlots(lives, cfg).sort(
        (a, b) => b.initiative - a.initiative || a.token.tieIndex - b.token.tieIndex || a.slotIndex - b.slotIndex,
      );
      for (const slot of slots) {
        if (activePlayers(lives).size < 2) break;
        if (slot.token.gone !== "none") continue;
        fireSlot(slot, lives, hostility, cfg, rng, roundEvents, () => seq++, firedOn, recordDecisions);
      }
      for (const token of lives) {
        if (token.gone === "none" && token.tactic === "disengageIfChallenged" && token.challenged) {
          roundEvents.push({
            seq: seq++,
            type: "tacticChange",
            token: token.id,
            from: "disengageIfChallenged",
            to: "disengage",
            reason: "armorDamaged",
          });
          token.tactic = "disengage";
        }
      }
      eventsByRound.push({ round, events: roundEvents });
      if (activePlayers(lives).size <= 1) {
        endReason = "oneSideLeft";
        break;
      }
    }
  }

  if (cfg.exploits.armorPrecision === "exact") {
    for (const token of lives) token.damage = Math.floor(token.damage);
  }

  return finish(
    setup,
    cfg,
    players,
    lives,
    hostility,
    participants,
    anchorOf,
    eventsByRound,
    endReason,
    roundsFought,
    admission.excluded,
    adoptedFrom,
  );
}

function makeLive(
  id: number,
  player: number,
  fleetId: string,
  fleetNum: number,
  design: BuiltDesign,
  anchor: Point,
  token: { quantity: number; quantityDamaged: number; damagePerShip: number },
  movementQb: number,
  mass: number,
  cargo: Cargo,
  plan: BattlePlan,
  shieldFactor = 1,
  silencedTorpedoes: BuiltDesign["weaponSlots"] = [],
): Live {
  const perShip = ionicShieldsPerShip(design.shields, shieldFactor);
  return {
    id,
    player,
    fleetId,
    fleetNum,
    design,
    x: anchor[0],
    y: anchor[1],
    quantity: token.quantity,
    quantityDamaged: token.quantityDamaged,
    damage: token.damagePerShip,
    shieldPool: perShip * token.quantity,
    shieldMax: perShip * token.quantity,
    movementQb,
    mass,
    cargo,
    plan,
    tactic: plan.tactic,
    tieIndex: 0,
    movesMade: 0,
    gone: "none",
    challenged: false,
    startQuantity: token.quantity,
    silencedTorpedoes,
  };
}

function recordWeapons(token: Live, cfg: BattleConfig): BattleRecord["tokens"][number]["weapons"] {
  const live = token.design.weaponSlots.map((slot) => weaponRecord(token, slot, cfg, false));
  const silenced = token.silencedTorpedoes.map((slot) => weaponRecord(token, slot, cfg, true));
  return [...live, ...silenced];
}

function weaponRecord(token: Live, slot: BuiltDesign["weaponSlots"][number], cfg: BattleConfig, disabled: boolean): BattleRecord["tokens"][number]["weapons"][number] {
  return {
    slot: slot.slotIndex,
    componentId: slot.componentId,
    count: slot.count,
    rangeB: scaledRange(slot.rangeS, token, cfg),
    initiative: Math.min(cfg.initiative.max, token.design.initiative + slot.initiative),
    power: slot.power,
    kind: slot.kind,
    ...(disabled ? { disabled: true } : {}),
    ...(slot.accuracy !== undefined ? { accuracy: slot.accuracy } : {}),
    ...(slot.gatling ? { gatling: true } : {}),
    ...(slot.sapper ? { sapper: true } : {}),
    ...(slot.capitalMissile ? { capitalMissile: true } : {}),
  };
}

function silenceTorpedoes(design: BuiltDesign): { design: BuiltDesign; silenced: BuiltDesign["weaponSlots"] } {
  const silenced = design.weaponSlots.filter((slot) => slot.kind === "torpedo");
  const weaponSlots = design.weaponSlots.filter((slot) => slot.kind !== "torpedo");
  return { design: { ...design, weaponSlots, hasWeapons: weaponSlots.length > 0 }, silenced };
}

function battleMovement(design: BuiltDesign, mass: number, dump: boolean, dampener: number, cfg: BattleConfig): number {
  if (design.isStarbase) return 0;
  let mq = starsMq({
    idealSpeed: design.idealSpeed,
    movementBonus: design.movementBonus,
    warMonger: design.warMonger,
    mass,
    numEngines: design.numEngines,
    minMq: cfg.speed.minMq,
    maxMq: cfg.speed.maxMq,
    starbase: false,
  });
  if (dump && design.cargoCapacity > 0) {
    const empty = starsMq({
      idealSpeed: design.idealSpeed,
      movementBonus: design.movementBonus,
      warMonger: design.warMonger,
      mass: design.mass,
      numEngines: design.numEngines,
      minMq: cfg.speed.minMq,
      maxMq: cfg.speed.maxMq,
      starbase: false,
    });
    mq = Math.max(cfg.speed.minMq, empty - cfg.speed.cargoDumpPenaltyMq);
  }
  mq = Math.min(cfg.speed.maxMq, Math.max(cfg.speed.minMq, mq - dampener));
  return mq * cfg.scale.movement;
}

function scaleCargo(cargo: Cargo, fraction: number): Cargo {
  return {
    ironium: cargo.ironium * fraction,
    boranium: cargo.boranium * fraction,
    germanium: cargo.germanium * fraction,
    colonists: cargo.colonists * fraction,
  };
}

function stackCost(design: BuiltDesign | undefined, quantity: number): number {
  if (!design) return 0;
  return (design.cost.resources + design.cost.ironium + design.cost.boranium + design.cost.germanium) * quantity;
}

function traitSet(design: BuiltDesign, shields = design.shields): Set<string> {
  const has = new Set<string>();
  if (design.weaponSlots.some((slot) => slot.kind === "beam")) has.add("beam");
  if (design.weaponSlots.some((slot) => slot.kind === "torpedo")) has.add("torpedo");
  if (design.weaponSlots.some((slot) => slot.capitalMissile)) has.add("capitalMissile");
  if (design.weaponSlots.some((slot) => slot.sapper)) has.add("sapper");
  if (design.weaponSlots.some((slot) => slot.gatling)) has.add("gatling");
  if (design.weaponSlots.some((slot) => slot.rangeS === 0)) has.add("rangeZero");
  if (design.hasBombs) has.add("bomb");
  if (shields > 0) has.add("shields");
  if (shields <= 0) has.add("noShields");
  if (design.torpedoJamming > 0) has.add("jammer");
  if (design.computer > 0) has.add("computer");
  return has;
}

function hostilityFor(setup: BattleSetup, cfg: BattleConfig, catalog?: DesignCatalog) {
  const players = setup.players.map((player) => player.num).sort((a, b) => a - b);
  const fleets = setup.fleets.map((fleet) => {
    const plan = setup.plans.find((entry) => entry.owner === fleet.owner && entry.plan.id === fleet.planId)?.plan;
    const armed = fleet.tokens.some((token) => {
      if (!catalog) return true;
      const design = setup.designs.find((item) => item.id === token.designId);
      if (!design) return false;
      const race = setup.players.find((player) => player.num === design.owner)?.race ?? { prt: "HE", lrts: [] };
      return buildDesign(design, race, catalog, cfg).hasWeapons;
    });
    return { owner: fleet.owner, armed, starbase: false, plan: plan ?? emptyPlan() };
  });
  return buildHostility({
    players,
    relations: setup.relations,
    fleets,
    starbaseCanInitiate: cfg.starbase.canInitiate,
  });
}

function emptyPlan(): BattlePlan {
  return {
    schemaVersion: 1,
    id: "default",
    name: "Default",
    targets: [{ class: "armed" }, { class: "any" }],
    tactic: "maximizeDamageRatio",
    attackWho: "enemies",
  };
}

function admit(
  fleets: BattleSetupFleet[],
  built: Map<string, BuiltDesign>,
  cfg: BattleConfig,
): { fleets: BattleSetupFleet[]; excluded: { player: number; fleetId: string; designId: string; quantity: number }[] } {
  const byPlayer = new Map<number, Stack[]>();
  for (const fleet of fleets) {
    for (const token of fleet.tokens) {
      const design = built.get(token.designId);
      const stack: Stack = {
        fleet,
        token,
        armed: design?.hasWeapons === true,
        cost: stackCost(design, token.quantity),
      };
      const list = byPlayer.get(fleet.owner) ?? [];
      list.push(stack);
      byPlayer.set(fleet.owner, list);
    }
  }
  const players = [...byPlayer.keys()].sort((a, b) => a - b);
  if (players.length === 0) return { fleets: [], excluded: [] };
  const share = Math.floor(cfg.tokens.max / players.length);
  const kept = new Map<number, Stack[]>();
  const waiting = new Map<number, Stack[]>();
  for (const player of players) {
    const ranked = rankStacks(byPlayer.get(player) ?? [], cfg);
    kept.set(player, ranked.slice(0, share));
    waiting.set(player, ranked.slice(share));
  }
  let room = cfg.tokens.max - [...kept.values()].reduce((sum, list) => sum + list.length, 0);
  while (room > 0) {
    let gave = false;
    for (const player of players) {
      const next = waiting.get(player)?.shift();
      if (!next) continue;
      kept.get(player)?.push(next);
      room -= 1;
      gave = true;
      if (room <= 0) break;
    }
    if (!gave) break;
  }
  const excluded = players.flatMap((player) =>
    (waiting.get(player) ?? []).map((stack) => ({
      player,
      fleetId: stack.fleet.id,
      designId: stack.token.designId,
      quantity: stack.token.quantity,
    })),
  );
  const keptStacks = players.flatMap((player) => kept.get(player) ?? []);
  const rebuilt = fleets
    .map((fleet) => {
      const tokens = keptStacks.filter((stack) => stack.fleet.id === fleet.id).map((stack) => stack.token);
      return tokens.length > 0 ? { ...fleet, tokens } : null;
    })
    .filter((fleet): fleet is BattleSetupFleet => fleet !== null);
  return { fleets: rebuilt, excluded };
}

function rankStacks(stacks: Stack[], cfg: BattleConfig): Stack[] {
  const copy = [...stacks];
  if (cfg.exploits.tokenAdmission === "fleetNumber") {
    copy.sort((a, b) => a.fleet.fleetNum - b.fleet.fleetNum || a.fleet.id.localeCompare(b.fleet.id) || a.token.designId.localeCompare(b.token.designId));
  } else {
    copy.sort(
      (a, b) =>
        Number(b.armed) - Number(a.armed) ||
        b.cost - a.cost ||
        a.fleet.fleetNum - b.fleet.fleetNum ||
        a.fleet.id.localeCompare(b.fleet.id) ||
        a.token.designId.localeCompare(b.token.designId),
    );
  }
  return copy;
}

function push(rounds: { round: number; events: BattleEvent[] }[], round: number, event: BattleEvent): void {
  const found = rounds.find((item) => item.round === round);
  if (found) found.events.push(event);
  else rounds.push({ round, events: [event] });
}

function stillHostile(tokens: readonly Live[], hostility: Hostility): boolean {
  const active = tokens.filter((token) => token.gone === "none" && token.quantity > 0);
  return active.some((token) => active.some((other) => hostility.get(token.player)?.has(other.player)));
}

function activePlayers(tokens: readonly Live[]): Set<number> {
  return new Set(tokens.filter((token) => token.gone === "none" && token.quantity > 0).map((token) => token.player));
}

function hasLaterFields(plan: BattlePlan): boolean {
  return Boolean(plan.slotRules?.length || plan.holdFire || plan.avoid?.length || plan.formation || plan.escort || plan.rules?.length || plan.starbase);
}

function nextMovementTactic(
  token: Live,
  tokens: readonly Live[],
  hostility: Hostility,
  setup: BattleSetup,
  round: number,
  cfg: BattleConfig,
): Tactic | null {
  if (token.tactic === "disengage") return null;
  if (retreats(token, tokens, hostility, setup, round)) return "disengage";
  const enemies = livingEnemies(token, tokens, hostility);
  const matched = enemies.some((enemy) => targetListed(token, enemy, cfg));
  const onlySappers = token.design.weaponSlots.length > 0 && token.design.weaponSlots.every((slot) => slot.sapper);
  const shieldsLeft = enemies.some((enemy) => enemy.shieldPool > 0);
  if (!matched || (onlySappers && !shieldsLeft)) return "disengage";
  return null;
}

function retreats(token: Live, tokens: readonly Live[], hostility: Hostility, setup: BattleSetup, round: number): boolean {
  const retreat = token.plan.retreat;
  if (!retreat?.when?.length) return false;
  const scope = retreat.scope === "fleet" ? tokens.filter((item) => item.fleetId === token.fleetId && item.player === token.player) : [token];
  const results = retreat.when.map((condition) => retreatMet(condition, token, scope, tokens, hostility, setup, round));
  return (retreat.mode ?? "any") === "all" ? results.every(Boolean) : results.some(Boolean);
}

function retreatMet(
  condition: RetreatCondition,
  token: Live,
  scope: readonly Live[],
  tokens: readonly Live[],
  hostility: Hostility,
  setup: BattleSetup,
  round: number,
): boolean {
  if ("armorLostPct" in condition) {
    const full = scope.reduce((sum, item) => sum + item.design.armor * item.startQuantity, 0);
    const left = scope.reduce((sum, item) => sum + Math.max(0, item.design.armor * item.quantity - item.damage * item.quantityDamaged), 0);
    return full > 0 && ((full - left) / full) * 100 >= condition.armorLostPct;
  }
  if ("shipsLostPct" in condition) {
    const start = scope.reduce((sum, item) => sum + item.startQuantity, 0);
    const lost = scope.reduce((sum, item) => sum + lostQty(item), 0);
    return start > 0 && (lost / start) * 100 >= condition.shipsLostPct;
  }
  if ("shieldsDown" in condition) return scope.some((item) => item.shieldMax > 0 && item.shieldPool <= 0);
  if ("armorDamaged" in condition) return scope.some((item) => item.damage > 0 || item.quantity < item.startQuantity);
  if ("outnumbered" in condition) {
    const friends = tokens.filter((item) => item.gone === "none" && item.player === token.player).reduce((sum, item) => sum + item.quantity, 0);
    const enemies = livingEnemies(token, tokens, hostility).reduce((sum, item) => sum + item.quantity, 0);
    return friends > 0 && enemies / friends >= condition.outnumbered.ratio;
  }
  if ("round" in condition) return round >= condition.round.gte;
  if ("designLost" in condition) {
    const had = tokens.some((item) => item.player === token.player && item.design.designId === condition.designLost);
    const living = tokens.some((item) => item.gone === "none" && item.player === token.player && item.design.designId === condition.designLost);
    return had && !living;
  }
  const friends = setup.players
    .map((player) => player.num)
    .filter((num) => num !== token.player && relationBetween(setup.relations, token.player, num) === "friend");
  return tokens.some((item) => item.gone === "retreated" && friends.includes(item.player));
}

function chooseStep(token: Live, tokens: readonly Live[], hostility: Hostility, cfg: BattleConfig, rng: () => number): Point | null {
  const steps = stepsFrom(token.x, token.y, cfg.board.width, cfg.board.height);
  if (token.tactic === "disengage" || token.plan.range?.stance === "hold") {
    if (token.plan.range?.stance === "hold" && token.tactic !== "disengage") return [token.x, token.y];
    const scored = steps.map((step) => ({ step, score: threatDistance(step, token, tokens, hostility, cfg) }));
    const best = Math.max(...scored.map((item) => item.score));
    const choices = scored.filter((item) => item.score === best);
    return choices[Math.floor(rng() * choices.length)]?.step ?? null;
  }
  const target = movementTarget(token, tokens, hostility, cfg);
  if (!target) return null;
  const desired = desiredRange(token, cfg);
  const current = chebyshev(token.x, token.y, target.x, target.y);
  if (current <= desired && (token.plan.range?.stance === "maxRange" || token.plan.range?.stance === "exact" || token.tactic === "maximizeDamageRatio")) {
    const away = steps
      .map((step) => ({ step, dist: chebyshev(step[0], step[1], target.x, target.y) }))
      .filter((item) => item.dist >= current && item.dist <= Math.max(desired, current))
      .sort((a, b) => b.dist - a.dist);
    return away[0]?.step ?? [token.x, token.y];
  }
  const center: Point = [(cfg.board.width - 1) / 2, (cfg.board.height - 1) / 2];
  const ranked = steps
    .map((step) => ({
      step,
      dist: chebyshev(step[0], step[1], target.x, target.y),
      center: chebyshev(step[0], step[1], center[0], center[1]),
    }))
    .sort((a, b) => a.dist - b.dist || a.center - b.center);
  return ranked[0]?.step ?? null;
}

function desiredRange(token: Live, cfg: BattleConfig): number {
  const ranges = token.design.weaponSlots.map((slot) => scaledRange(slot.rangeS, token, cfg));
  const longest = ranges.length > 0 ? Math.max(...ranges) : 0;
  const shortest = ranges.length > 0 ? Math.min(...ranges) : 0;
  const stance = token.plan.range?.stance ?? "auto";
  if (stance === "exact") return token.plan.range?.distance ?? longest;
  if (stance === "maxRange") return longest;
  if (stance === "pointBlank") return cfg.scale.pointBlankRange;
  if (stance === "allWeapons") return shortest;
  if (stance === "hold") return 0;
  if (token.tactic === "maximizeDamageRatio" || token.tactic === "minimizeDamageToSelf") return longest;
  if (token.design.weaponSlots.some((slot) => slot.kind === "beam")) return 0;
  return longest;
}

function scaledRange(rangeS: number, token: Live, cfg: BattleConfig): number {
  const bonus = token.design.isStarbase && cfg.exploits.respectStarbaseRangeBonus ? token.design.rangeBonusS : 0;
  if (rangeS <= 0) return cfg.scale.pointBlankRange;
  return rangeS * cfg.scale.range + bonus;
}

function movementTarget(token: Live, tokens: readonly Live[], hostility: Hostility, cfg: BattleConfig): Live | null {
  const enemies = livingEnemies(token, tokens, hostility);
  let best: Live | null = null;
  let bestIndex = Infinity;
  let bestScore = -Infinity;
  for (const enemy of enemies) {
    const index = selectorIndex(token, enemy, cfg);
    if (index < 0) continue;
    const score = attractiveness(attrInput(token, enemy, cfg));
    if (index < bestIndex || (index === bestIndex && score > bestScore)) {
      best = enemy;
      bestIndex = index;
      bestScore = score;
    }
  }
  return best;
}

function livingEnemies(token: Live, tokens: readonly Live[], hostility: Hostility): Live[] {
  return tokens.filter((other) => other.gone === "none" && other.quantity > 0 && hostility.get(token.player)?.has(other.player));
}

function threatDistance(step: Point, token: Live, tokens: readonly Live[], hostility: Hostility, cfg: BattleConfig): number {
  const enemies = livingEnemies(token, tokens, hostility);
  if (enemies.length === 0) return 0;
  let worst = Infinity;
  for (const enemy of enemies) {
    const range = Math.max(0, ...enemy.design.weaponSlots.map((slot) => scaledRange(slot.rangeS, enemy, cfg)), 0);
    const dist = chebyshev(step[0], step[1], enemy.x, enemy.y) - range;
    if (dist < worst) worst = dist;
  }
  return worst;
}

function stepsFrom(x: number, y: number, width: number, height: number): Point[] {
  const steps: Point[] = [[x, y]];
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < width && ny < height) steps.push([nx, ny]);
    }
  }
  return steps;
}

function weaponSlots(tokens: readonly Live[], cfg: BattleConfig): Slot[] {
  const slots: Slot[] = [];
  for (const token of tokens) {
    if (token.gone !== "none") continue;
    for (const slot of token.design.weaponSlots) {
      slots.push({
        token,
        slotIndex: slot.slotIndex,
        kind: slot.kind,
        power: slot.power,
        count: slot.count,
        rangeS: slot.rangeS,
        rangeB: scaledRange(slot.rangeS, token, cfg),
        initiative: Math.min(cfg.initiative.max, token.design.initiative + slot.initiative),
        accuracy: slot.accuracy ?? 0,
        gatling: slot.gatling === true,
        sapper: slot.sapper === true,
        capital: slot.capitalMissile === true,
      });
    }
  }
  return slots;
}

function fireSlot(
  slot: Slot,
  tokens: Live[],
  hostility: Hostility,
  cfg: BattleConfig,
  rng: () => number,
  events: BattleEvent[],
  nextSeq: () => number,
  firedOn: Set<number>,
  recordDecisions: boolean,
): void {
  const targets = livingEnemies(slot.token, tokens, hostility).filter((token) => {
    const dist = chebyshev(slot.token.x, slot.token.y, token.x, token.y);
    if (dist > slot.rangeB) return false;
    if (slot.sapper && token.shieldPool <= 0) return false;
    return targetListed(slot.token, token, cfg);
  });
  if (targets.length === 0) return;
  const ordered = pickTargets(slot, targets, cfg, firedOn);
  const first = ordered[0];
  if (recordDecisions && first) {
    events.push({
      seq: nextSeq(),
      type: "decision",
      token: slot.token.id,
      chosenTarget: first.id,
      selectorIndex: Math.max(0, selectorIndex(slot.token, first, cfg)),
      reason: slot.token.plan.fireMode ?? "attractiveness",
    });
  }
  if (slot.kind === "torpedo") {
    if (first) fireTorpedo(slot, first, cfg, rng, events, nextSeq, firedOn);
    return;
  }
  if (slot.gatling) {
    for (const target of ordered) applyBeam(slot, target, cfg, events, nextSeq, slot.token.quantity, null);
    return;
  }
  let killsLeft = slot.token.quantity;
  let carry: number | null = null;
  for (const target of ordered) {
    if (killsLeft <= 0) break;
    const applied = applyBeam(slot, target, cfg, events, nextSeq, killsLeft, carry);
    killsLeft -= applied.killed;
    carry = applied.leftover;
    if (carry <= 0) break;
  }
}

function applyBeam(
  slot: Slot,
  target: Live,
  cfg: BattleConfig,
  events: BattleEvent[],
  nextSeq: () => number,
  killLimit: number,
  carry: number | null,
): { killed: number; leftover: number } {
  const dist = chebyshev(slot.token.x, slot.token.y, target.x, target.y);
  let damage = carry ?? 0;
  if (carry === null) {
    const dropRange = slot.gatling || slot.rangeS <= 0 ? 0 : slot.rangeS * cfg.scale.range;
    const raw = slot.power * slot.count * slot.token.quantity * slot.token.design.beamBonus;
    damage = beamDamageAtDistance(raw, dropRange, slot.gatling ? 0 : dist, target.design.beamDefense, cfg.beam.rangeDropoff);
  }
  const shieldDmg = Math.min(target.shieldPool, damage);
  target.shieldPool -= shieldDmg;
  let armorDmg = 0;
  let killed = 0;
  let leftover = 0;
  if (!slot.sapper && damage > shieldDmg) {
    const hit = applyArmorDamage(armorOf(target), damage - shieldDmg, killLimit, cfg.exploits.armorPrecision);
    armorDmg = hit.armorDamage;
    killed = hit.destroyed;
    leftover = hit.leftover;
    target.quantity = hit.quantity;
    target.quantityDamaged = hit.quantityDamaged;
    target.damage = hit.damage;
    if (armorDmg > 0) target.challenged = true;
  }
  if (target.quantity <= 0) target.gone = "destroyed";
  events.push({
    seq: nextSeq(),
    type: "beam",
    token: slot.token.id,
    slot: slot.slotIndex,
    target: target.id,
    from: [slot.token.x, slot.token.y],
    to: [target.x, target.y],
    distance: dist,
    shieldDmg,
    armorDmg,
    killed,
    targetAfter: after(target),
  });
  if (target.gone === "destroyed") events.push({ seq: nextSeq(), type: "destroyed", token: target.id });
  return { killed, leftover };
}

function fireTorpedo(
  slot: Slot,
  target: Live,
  cfg: BattleConfig,
  rng: () => number,
  events: BattleEvent[],
  nextSeq: () => number,
  firedOn: Set<number>,
): void {
  const accuracy = torpedoAccuracy(slot.accuracy, target.design.torpedoJamming, slot.token.design.computer, cfg.torpedo.minAccuracy);
  const count = slot.count * slot.token.quantity;
  let hits = 0;
  if (cfg.torpedo.expectedValueAbove > 0 && count > cfg.torpedo.expectedValueAbove) hits = Math.floor(count * accuracy);
  else for (let shot = 0; shot < count; shot += 1) if (rng() < accuracy) hits += 1;
  const misses = count - hits;
  let power = slot.power;
  if (slot.capital && target.shieldPool <= 0) power *= cfg.torpedo.capitalMissileMultiplier;
  const missShield = misses * power * cfg.torpedo.missSplash;
  const hitShield = (hits * power) / 2;
  let hitArmor = (hits * power) / 2;
  const shieldBefore = target.shieldPool;
  const missAbsorbed = Math.min(shieldBefore, missShield);
  const hitAbsorbed = Math.min(Math.max(0, shieldBefore - missAbsorbed), hitShield);
  target.shieldPool = Math.max(0, shieldBefore - missAbsorbed - hitAbsorbed);
  hitArmor += hitShield - hitAbsorbed;
  const hit = applyArmorDamage(armorOf(target), hitArmor, hits, cfg.exploits.armorPrecision);
  target.quantity = hit.quantity;
  target.quantityDamaged = hit.quantityDamaged;
  target.damage = hit.damage;
  if (hit.armorDamage > 0) target.challenged = true;
  if (target.quantity <= 0) target.gone = "destroyed";
  firedOn.add(target.id);
  events.push({
    seq: nextSeq(),
    type: "torpedo",
    token: slot.token.id,
    slot: slot.slotIndex,
    target: target.id,
    fired: count,
    hits,
    misses,
    shieldDmg: missAbsorbed + hitAbsorbed,
    armorDmg: hit.armorDamage,
    killed: hit.destroyed,
    targetAfter: after(target),
  });
  if (target.gone === "destroyed") events.push({ seq: nextSeq(), type: "destroyed", token: target.id });
}

function armorOf(token: Live): { armor: number; quantity: number; quantityDamaged: number; damage: number } {
  return { armor: token.design.armor, quantity: token.quantity, quantityDamaged: token.quantityDamaged, damage: token.damage };
}

function after(token: Live): { quantity: number; quantityDamaged: number; damagePct: number; shieldPool: number } {
  const pct = token.design.armor <= 0 ? 0 : (token.damage / token.design.armor) * 100;
  return {
    quantity: token.quantity,
    quantityDamaged: token.quantityDamaged,
    damagePct: Math.round(pct * 10) / 10,
    shieldPool: token.shieldPool,
  };
}

function targetListed(attacker: Live, target: Live, cfg: BattleConfig): boolean {
  return selectorIndex(attacker, target, cfg) >= 0;
}

function selectorIndex(attacker: Live, target: Live, cfg: BattleConfig): number {
  for (let index = 0; index < attacker.plan.targets.length; index += 1) {
    const selector = attacker.plan.targets[index];
    if (!selector || selector.class === "none") return -1;
    if (selectorMatches(selector, target, cfg)) return index;
  }
  return -1;
}

function selectorMatches(selector: BattlePlan["targets"][number], target: Live, cfg: BattleConfig): boolean {
  const has = traitSet(target.design, target.shieldPool);
  return matchesTarget(selector, {
    hullType: target.design.hullType,
    hullId: target.design.hullId,
    designId: target.design.designId,
    sizeRank: target.design.sizeRank,
    armed: target.design.hasWeapons,
    hasBombs: target.design.hasBombs,
    cargoCapacity: target.design.cargoCapacity,
    shieldPool: target.shieldPool,
    shieldMax: target.shieldMax,
    damage: target.damage,
    player: target.player,
    has,
    cost: target.design.cost.resources + target.design.cost.boranium,
    sideAverageCost: target.design.cost.resources + target.design.cost.boranium,
    screenFraction: cfg.plans.screenCostFraction,
  });
}

function pickTargets(slot: Slot, targets: Live[], cfg: BattleConfig, firedOn: Set<number>): Live[] {
  const mode = slot.token.plan.fireMode ?? "attractiveness";
  const scored = targets.map((target) => ({
    target,
    score: attractiveness(attrInput(slot.token, target, cfg)),
    threat: target.design.weaponSlots.reduce((sum, weapon) => sum + weapon.power * weapon.count, 0) * target.quantity,
  }));
  const byScore = [...scored].sort((a, b) => b.score - a.score || a.target.id - b.target.id);
  if (mode === "spread") {
    const fresh = byScore.filter((item) => !firedOn.has(item.target.id));
    return (fresh.length > 0 ? fresh : byScore).map((item) => item.target);
  }
  if (mode === "focus" || mode === "finishWounded") {
    const hit = byScore.filter((item) => item.target.quantityDamaged > 0 || item.target.damage > 0);
    return (hit.length > 0 ? hit : byScore).map((item) => item.target);
  }
  if (mode === "biggestThreat") {
    return [...scored].sort((a, b) => b.threat - a.threat || b.score - a.score || a.target.id - b.target.id).map((item) => item.target);
  }
  return byScore.map((item) => item.target);
}

function attrInput(attacker: Live, target: Live, cfg: BattleConfig) {
  const slot = attacker.design.weaponSlots[0];
  const kind = slot?.sapper ? "sapper" : slot?.kind === "torpedo" ? "torpedo" : "beam";
  return {
    kind: kind as "beam" | "sapper" | "torpedo",
    resources: target.design.cost.resources,
    boranium: target.design.cost.boranium,
    quantity: target.quantity,
    armor: target.design.armor,
    damage: target.damage,
    quantityDamaged: target.quantityDamaged,
    shieldPool: target.shieldPool,
    deflector: target.design.beamDefense,
    accuracy: torpedoAccuracy(slot?.accuracy ?? 0.5, target.design.torpedoJamming, attacker.design.computer, cfg.torpedo.minAccuracy),
    capital: slot?.capitalMissile === true,
    accountForKillCap: cfg.exploits.accountForTorpedoKillCap,
  };
}

function mapHostility(hostility: Hostility): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const [owner, targets] of [...hostility.entries()].sort((a, b) => a[0] - b[0])) {
    out[String(owner)] = [...targets].sort((a, b) => a - b);
  }
  return out;
}

function finish(
  setup: BattleSetup,
  cfg: BattleConfig,
  players: BattleSetup["players"],
  lives: Live[],
  hostility: Hostility,
  participants: Set<number>,
  anchorOf: Map<number, Point>,
  rounds: { round: number; events: BattleEvent[] }[],
  endReason: BattleRecord["result"]["endReason"],
  roundsFought: number,
  excluded: { player: number; fleetId: string; designId: string; quantity: number }[],
  adoptedFrom: string | undefined,
): BattleRecord {
  const byPlayer: BattleRecord["result"]["byPlayer"] = {};
  const cargoLost: BattleRecord["result"]["cargoLost"] = {};
  for (const player of players) {
    const own = lives.filter((token) => token.player === player.num);
    const lostOf = (token: Live) => lostQty(token);
    byPlayer[String(player.num)] = {
      shipsStart: own.reduce((sum, token) => sum + token.startQuantity, 0),
      shipsLost: own.reduce((sum, token) => sum + lostOf(token), 0),
      shipsRetreated: own.filter((token) => token.gone === "retreated").reduce((sum, token) => sum + token.quantity, 0),
      damageDealt: 0,
      damageTaken: 0,
      resourcesLost: own.reduce((sum, token) => sum + token.design.cost.resources * lostOf(token), 0),
      mineralsLost: {
        ironium: own.reduce((sum, token) => sum + token.design.cost.ironium * lostOf(token), 0),
        boranium: own.reduce((sum, token) => sum + token.design.cost.boranium * lostOf(token), 0),
        germanium: own.reduce((sum, token) => sum + token.design.cost.germanium * lostOf(token), 0),
      },
    };
    cargoLost[String(player.num)] = own.reduce(
      (sum, token) => {
        const fraction = token.startQuantity > 0 ? lostOf(token) / token.startQuantity : 0;
        return {
          ironium: sum.ironium + token.cargo.ironium * fraction,
          boranium: sum.boranium + token.cargo.boranium * fraction,
          germanium: sum.germanium + token.cargo.germanium * fraction,
          colonists: sum.colonists + token.cargo.colonists * fraction,
        };
      },
      { ironium: 0, boranium: 0, germanium: 0, colonists: 0 },
    );
  }
  for (const round of rounds) {
    for (const event of round.events) {
      if (event.type !== "beam" && event.type !== "torpedo") continue;
      const attacker = lives.find((token) => token.id === event.token);
      const target = lives.find((token) => token.id === event.target);
      if (!attacker || !target) continue;
      const dealt = event.shieldDmg + event.armorDmg;
      const from = byPlayer[String(attacker.player)];
      const to = byPlayer[String(target.player)];
      if (from) from.damageDealt += dealt;
      if (to) to.damageTaken += dealt;
    }
  }
  const salvage = { ironium: 0, boranium: 0, germanium: 0, depositedOnPlanet: setup.location.kind === "planet" };
  for (const token of lives) {
    const qty = lostQty(token);
    salvage.ironium += token.design.cost.ironium * qty * cfg.salvage.fraction;
    salvage.boranium += token.design.cost.boranium * qty * cfg.salvage.fraction;
    salvage.germanium += token.design.cost.germanium * qty * cfg.salvage.fraction;
  }
  const present = new Set(lives.filter((token) => token.gone !== "destroyed").map((token) => token.player));
  const destroyedDesigns = [...new Set(lives.filter((token) => lostQty(token) > 0).map((token) => token.design.designId))];
  const banner = battleBanner(setup.environment);
  return {
    schemaVersion: 1,
    engineVersion: "battle-1.0.0",
    configHash: `fnv1a:${hash32(canonicalJson(cfg)).toString(16)}`,
    seed: setup.seed,
    ...(banner ? { banner } : {}),
    board: { width: cfg.board.width, height: cfg.board.height },
    scale: { range: cfg.scale.range, movement: cfg.scale.movement },
    rounds: { max: cfg.rounds.max, log: rounds },
    players: players.map((player) => ({
      num: player.num,
      name: player.name,
      anchor: anchorOf.get(player.num) ?? [0, 0],
      participant: participants.has(player.num),
      ...(player.color ? { color: player.color } : {}),
    })),
    hostility: mapHostility(hostility),
    tokens: lives.map((token) => ({
      id: token.id,
      player: token.player,
      fleetId: token.fleetId,
      designId: token.design.designId,
      designName: token.design.name,
      hullId: token.design.hullId,
      hullType: token.design.hullType,
      start: anchorOf.get(token.player) ?? [0, 0],
      quantity: token.startQuantity,
      quantityDamaged: 0,
      damagePerShip: 0,
      armorPerShip: token.design.armor,
      shieldPool: token.shieldMax,
      initiative: token.design.initiative,
      movementQb: token.movementQb,
      mass: token.mass,
      isStarbase: token.design.isStarbase,
      weapons: recordWeapons(token, cfg),
      plan: {
        tactic: token.plan.tactic,
        targets: token.plan.targets,
        attackWho: token.plan.attackWho,
        ...(token.plan.dumpCargo !== undefined ? { dumpCargo: token.plan.dumpCargo } : {}),
        ...(token.plan.fireMode ? { fireMode: token.plan.fireMode } : {}),
        ...(token.plan.range ? { range: token.plan.range } : {}),
        ...(token.plan.retreat ? { retreat: token.plan.retreat } : {}),
      },
    })),
    ...(excluded.length > 0 ? { excluded } : {}),
    ...(adoptedFrom ? { starbase: { adoptedFromFleetId: adoptedFrom } } : {}),
    result: {
      endReason,
      roundsFought,
      byPlayer,
      survivors: lives
        .filter((token) => token.gone === "none" && token.quantity > 0)
        .map((token) => ({
          token: token.id,
          quantity: token.quantity,
          quantityDamaged: token.quantityDamaged,
          damagePerShip: token.damage,
        })),
      salvage,
      cargoLost,
      techGainCandidates: [...present].sort((a, b) => a - b).map((player) => ({ player, fromDesigns: destroyedDesigns })),
    },
  };
}

function lostQty(token: Live): number {
  if (token.gone === "destroyed") return token.startQuantity;
  return Math.max(0, token.startQuantity - token.quantity);
}
