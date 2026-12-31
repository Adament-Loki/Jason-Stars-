import type {
  DesignContext,
  GameState,
  OrderOp,
  PlayerState,
  QueueItem,
  ShipDesign,
  TurnOrders,
  ValidationMessage,
} from "@jason-stars/contracts";
import { ORDER_OPS } from "@jason-stars/contracts";
import { defaultBattleConfig } from "../../battle/config.js";
import { validatePlan } from "../../battle/plans.js";
import { NEUTRAL_MODIFIERS } from "../../design/availability.js";
import { designCap } from "../../design/caps.js";
import { libraryVersion } from "../../design/spec.js";
import { designValidity, validateDesignFull } from "../../design/validate.js";
import { validateAllocation, readAllocation, readLocks } from "../../research/allocation-edit.js";
import { isField, type Field } from "../../research/fields.js";
import { normalizedGrWeights } from "../../research/allocate.js";
import { emit, type TurnContext } from "../context.js";
import { buildsInstallations, generalizedResearch, prtOf, lrtsOf } from "../race-rules.js";

const RELATIONS = new Set(["friend", "neutral", "enemy"]);

export function validateOrders(state: GameState, orders: TurnOrders, rules: TurnContext["rules"]): ValidationMessage[] {
  const player = state.players.find((item) => item.num === orders.playerNum);
  if (!player) return [{ severity: "error", code: "unknownPlayer", message: "That seat is not in this game." }];
  const messages: ValidationMessage[] = [];
  const temps = new Set<string>();
  // Draft checks see battle plans created earlier in the same order list, matching applyOrders.
  const workingPlayer: PlayerState = { ...player, battlePlans: player.battlePlans.map((plan) => ({ ...plan, targets: plan.targets.map((target) => ({ ...target })) })) };
  if (orders.ops.length > rules.gameConfig.economy.maxOps) {
    messages.push({ severity: "error", code: "tooManyOps", message: `A draft may hold at most ${rules.gameConfig.economy.maxOps} orders.` });
  }
  orders.ops.forEach((op, index) => {
    const planOp = op.op === "createBattlePlan" || op.op === "updateBattlePlan" || op.op === "deleteBattlePlan" || op.op === "setFleetBattlePlan";
    const problem = checkOp(state, planOp ? workingPlayer : player, op, temps, rules);
    if (problem) messages.push({ ...problem, path: `ops.${index}` });
    else if (op.op === "createBattlePlan") workingPlayer.battlePlans.push({ ...op.plan });
    else if (op.op === "updateBattlePlan") {
      const planIndex = workingPlayer.battlePlans.findIndex((plan) => plan.id === op.plan.id);
      if (planIndex >= 0) workingPlayer.battlePlans[planIndex] = { ...op.plan };
    } else if (op.op === "deleteBattlePlan") {
      workingPlayer.battlePlans = workingPlayer.battlePlans.filter((plan) => plan.id !== op.planId);
    }
    if (op.op === "createDesign" || op.op === "copyDesign") temps.add(op.tempId);
    if (op.op === "splitFleet") temps.add(op.newFleetTempId);
  });
  return messages;
}

export function applyOrders(ctx: TurnContext, ordersBySeat: Readonly<Record<number, TurnOrders>>): void {
  const players = [...ctx.state.players].sort((left, right) => left.num - right.num);
  for (const player of players) {
    if (player.status !== "active") continue;
    const orders = ordersBySeat[player.num];
    if (!orders) continue;
    const temps = new Map<string, string>();
    const limit = ctx.rules.gameConfig.economy.maxOps;
    orders.ops.forEach((op, index) => {
      if (index >= limit) {
        skip(ctx, player.num, index, "tooManyOps", "Too many orders.");
        return;
      }
      const problem = checkOp(ctx.state, player, op, new Set(temps.keys()), ctx.rules);
      if (problem) {
        skip(ctx, player.num, index, problem.code, problem.message);
        return;
      }
      applyOp(ctx, player, op, temps);
    });
  }
}

function skip(ctx: TurnContext, playerNum: number, index: number, code: string, message: string): void {
  emit(ctx, "orderSkipped", [playerNum], { playerNum, index, code, message });
}

function checkOp(
  state: GameState,
  player: PlayerState,
  op: OrderOp,
  temps: ReadonlySet<string>,
  rules: TurnContext["rules"],
): ValidationMessage | null {
  if (!ORDER_OPS.includes(op.op)) return err("unknownOp", "Unknown order.");
  switch (op.op) {
    case "setResearch":
      return checkResearch(player, op, rules);
    case "setQueue":
      return checkQueue(state, player, op.planetId, op.items, temps);
    case "applyQueueTemplate": {
      if (!player.productionTemplates.some((item) => item.id === op.templateId)) return err("unknownTemplate", "No such production template.");
      for (const planetId of op.planetIds) {
        const owned = ownedPlanet(state, player, planetId);
        if (owned) return owned;
      }
      return null;
    }
    case "setLeftoverToResearch":
    case "setRouteTarget":
      return ownedPlanet(state, player, op.planetId) ?? targetPlanet(state, op.op === "setRouteTarget" ? op.targetPlanetId : null);
    case "setPacketTarget":
      return ownedPlanet(state, player, op.planetId) ?? targetPlanet(state, op.targetPlanetId) ?? (Number.isInteger(op.warp) && op.warp >= 0 ? null : err("invalidQueue", "Packet warp must be a whole number."));
    case "saveQueueTemplate":
      if (!op.template.id || !op.template.name) return err("invalidQueue", "A template needs an id and a name.");
      return checkItems(state, player, op.template.items, temps, false);
    case "deleteQueueTemplate":
      return player.productionTemplates.some((item) => item.id === op.id) ? null : err("unknownTemplate", "No such production template.");
    case "setWaypoints": {
      const owned = ownedFleet(state, player, op.fleetId);
      if (owned) return owned;
      if (op.waypoints.length === 0) return err("badWaypoint", "A fleet needs at least one waypoint.");
      for (const waypoint of op.waypoints) {
        if (waypoint.target.kind === "mysteryTrader" && !(state.mysteryTrader?.traders.length)) {
          return err("badWaypoint", "No Mystery Trader is in this game.");
        }
        if (waypoint.target.kind === "wormhole") {
          const wormholeId = waypoint.target.id;
          if (!state.wormholes.some((pair) => pair.id === wormholeId)) return err("badWaypoint", "No such wormhole.");
        }
      }
      return null;
    }
    case "setFleetName":
      return ownedFleet(state, player, op.fleetId) ?? (op.name.trim().length > 0 && op.name.length <= 32 ? null : err("badWaypoint", "Fleet name must be 1 to 32 characters."));
    case "setFleetBattlePlan":
      return ownedFleet(state, player, op.fleetId) ?? (player.battlePlans.some((plan) => plan.id === op.planId) ? null : err("badPlan", "No such battle plan."));
    case "setRepeatOrders":
      return ownedFleet(state, player, op.fleetId);
    case "splitFleet":
      return checkSplit(state, player, op, temps);
    case "splitAll":
      return checkSplitAll(state, player, op, temps);
    case "mergeFleets":
      return checkMerge(state, player, op);
    case "transferCargo":
      return checkTransfer(state, player, op);
    case "createDesign":
      return checkNewDesign(state, player, op.tempId, op.design, temps, rules);
    case "updateDesign":
      return checkUpdateDesign(state, player, op, rules);
    case "copyDesign":
      return checkCopy(state, player, op.designId, op.tempId, temps, rules);
    case "deleteDesign":
      return checkDelete(state, player, op.designId, op.confirmDestroy);
    case "setDesignObsolete":
      return ownDesign(state, player, op.designId) ? null : err("unknownDesign", "No such design.");
    case "createBattlePlan":
    case "updateBattlePlan":
      return checkPlan(player, op.plan, op.op === "createBattlePlan");
    case "deleteBattlePlan":
      return player.battlePlans.some((plan) => plan.id === op.planId && !plan.builtIn) ? null : err("badPlan", "That battle plan cannot be deleted.");
    case "setRelation":
      return checkRelation(state, player, op.playerNum, op.relation);
    case "sendMessage":
      return checkMessage(state, player, op.toPlayer, op.text, rules.gameConfig.economy.messageMax);
    case "setMinefieldDetonate": {
      const field = state.minefields.find((item) => item.id === op.minefieldId);
      if (!field) return err("missingObject", "No such minefield.");
      if (field.owner !== player.num) return err("notOwner", "That minefield is not yours.");
      return null;
    }
    case "resign":
      return op.confirm === true ? null : err("resignUnconfirmed", "Resign needs confirmation.");
    default:
      return err("unknownOp", "Unknown order.");
  }
}

function applyOp(ctx: TurnContext, player: PlayerState, op: OrderOp, temps: Map<string, string>): void {
  const state = ctx.state;
  switch (op.op) {
    case "setResearch": {
      player.research.budgetPct = op.budgetPct;
      if (generalizedResearch(player)) {
        if (op.grPrimary && isField(op.grPrimary)) player.research.grPrimary = op.grPrimary;
        const weights = normalizedGrWeights(ctx.rules.registry.config, player.research.grPrimary);
        player.research.allocation = weights;
      } else {
        const allocation = readAllocation(op.allocation);
        if (allocation) player.research.allocation = allocation;
        const locks = readLocks(op.locks, player.research.locks);
        if (locks) player.research.locks = locks;
      }
      return;
    }
    case "setQueue": {
      const planet = state.planets.find((item) => item.id === op.planetId);
      if (planet) planet.queue = op.items.map((item) => rewriteItem(item, temps));
      return;
    }
    case "applyQueueTemplate": {
      const template = player.productionTemplates.find((item) => item.id === op.templateId);
      if (!template) return;
      for (const planetId of op.planetIds) {
        const planet = state.planets.find((item) => item.id === planetId && item.owner === player.num);
        if (planet) planet.queue = template.items.map((item) => ({ ...item }));
      }
      return;
    }
    case "setLeftoverToResearch": {
      const planet = state.planets.find((item) => item.id === op.planetId);
      if (planet) planet.leftoverToResearch = op.value;
      return;
    }
    case "setPacketTarget": {
      const planet = state.planets.find((item) => item.id === op.planetId);
      if (planet) planet.packetTarget = op.targetPlanetId ? { planetId: op.targetPlanetId, warp: op.warp } : null;
      return;
    }
    case "setRouteTarget": {
      const planet = state.planets.find((item) => item.id === op.planetId);
      if (planet) planet.routeTarget = op.targetPlanetId;
      return;
    }
    case "saveQueueTemplate": {
      const index = player.productionTemplates.findIndex((item) => item.id === op.template.id);
      const copy = { id: op.template.id, name: op.template.name, items: op.template.items.map((item) => ({ ...item })) };
      if (index >= 0) player.productionTemplates[index] = copy;
      else player.productionTemplates.push(copy);
      return;
    }
    case "deleteQueueTemplate":
      player.productionTemplates = player.productionTemplates.filter((item) => item.id !== op.id);
      return;
    case "setWaypoints": {
      const fleet = state.fleets.find((item) => item.id === op.fleetId);
      if (fleet) fleet.waypoints = op.waypoints.map((item) => ({ ...item }));
      return;
    }
    case "setFleetName": {
      const fleet = state.fleets.find((item) => item.id === op.fleetId);
      if (fleet) fleet.name = op.name.trim();
      return;
    }
    case "setFleetBattlePlan": {
      const fleet = state.fleets.find((item) => item.id === op.fleetId);
      if (fleet) fleet.battlePlanId = op.planId;
      return;
    }
    case "setRepeatOrders": {
      const fleet = state.fleets.find((item) => item.id === op.fleetId);
      if (fleet) fleet.repeatOrders = op.value;
      return;
    }
    case "splitFleet":
      applySplit(ctx, player, op, temps);
      return;
    case "splitAll":
      applySplitAll(ctx, player, op, temps);
      return;
    case "mergeFleets":
      applyMerge(ctx, player, op);
      return;
    case "transferCargo":
      applyTransfer(ctx, player, op);
      return;
    case "createDesign": {
      const id = `d${state.nextId.design}`;
      state.nextId.design += 1;
      temps.set(op.tempId, id);
      state.designs.push(stampDesign(op.design, id, player.num, state.year, ctx));
      return;
    }
    case "updateDesign": {
      const index = state.designs.findIndex((item) => item.id === op.designId);
      if (index >= 0) state.designs[index] = stampDesign(op.design, op.designId, player.num, state.year, ctx, op.version + 1);
      return;
    }
    case "copyDesign": {
      const source = state.designs.find((item) => item.id === op.designId);
      if (!source) return;
      const id = `d${state.nextId.design}`;
      state.nextId.design += 1;
      temps.set(op.tempId, id);
      state.designs.push(stampDesign({ ...source, name: op.name ?? `${source.name} copy`, slots: source.slots.map((slot) => ({ ...slot })) }, id, player.num, state.year, ctx));
      return;
    }
    case "deleteDesign": {
      if (op.confirmDestroy) destroyDesign(state, op.designId);
      state.designs = state.designs.filter((item) => item.id !== op.designId);
      return;
    }
    case "setDesignObsolete": {
      const design = state.designs.find((item) => item.id === op.designId);
      if (design) design.obsolete = op.value;
      return;
    }
    case "createBattlePlan":
      player.battlePlans.push({ ...op.plan });
      return;
    case "updateBattlePlan": {
      const index = player.battlePlans.findIndex((plan) => plan.id === op.plan.id);
      if (index >= 0) player.battlePlans[index] = { ...op.plan };
      return;
    }
    case "deleteBattlePlan":
      player.battlePlans = player.battlePlans.filter((plan) => plan.id !== op.planId);
      return;
    case "setRelation":
      player.relations[String(op.playerNum)] = op.relation;
      return;
    case "sendMessage":
      ctx.messages.push({ from: player.num, to: op.toPlayer, text: op.text });
      return;
    case "setMinefieldDetonate": {
      const field = state.minefields.find((item) => item.id === op.minefieldId);
      if (field && field.owner === player.num) field.detonating = op.value;
      return;
    }
    case "resign":
      player.status = "resigned";
      emit(ctx, "playerResigned", "all", { playerNum: player.num });
      return;
    default:
      return;
  }
}

function checkResearch(player: PlayerState, op: Extract<OrderOp, { op: "setResearch" }>, rules: TurnContext["rules"]): ValidationMessage | null {
  const generalized = generalizedResearch(player);
  const allocation = generalized ? null : readAllocation(op.allocation);
  const locks = readLocks(op.locks, player.research.locks) ?? player.research.locks;
  const result = validateAllocation({
    allocation,
    budgetPct: op.budgetPct,
    config: rules.registry.config,
    generalized,
    locks,
    previous: player.research.allocation as Record<Field, number>,
    previousLocks: player.research.locks as Record<Field, boolean>,
  });
  if (!result.ok) return err("invalidResearch", result.message);
  if (op.grPrimary && !isField(op.grPrimary)) return err("invalidResearch", "Unknown research field.");
  return null;
}

function checkQueue(state: GameState, player: PlayerState, planetId: string, items: QueueItem[], temps: ReadonlySet<string>): ValidationMessage | null {
  const owned = ownedPlanet(state, player, planetId);
  if (owned) return owned;
  return checkItems(state, player, items, temps, true);
}

function checkItems(state: GameState, player: PlayerState, items: QueueItem[], temps: ReadonlySet<string>, onPlanet: boolean): ValidationMessage | null {
  if (!Array.isArray(items)) return err("invalidQueue", "Queue items must be a list.");
  for (const item of items) {
    if (!item || typeof item.quantity !== "number" || !Number.isInteger(item.quantity) || item.quantity < 1) {
      return err("invalidQueue", "Each queue item needs a positive quantity.");
    }
    if (onPlanet && !buildsInstallations(player) && (item.kind === "mines" || item.kind === "factories" || item.kind === "defenses" || item.kind === "scanner" || item.kind === "autoMines" || item.kind === "autoFactories" || item.kind === "autoDefenses")) {
      return err("arInstallations", "This race does not build planetary installations.");
    }
    if (item.kind === "ship" || item.kind === "starbase") {
      const id = item.designId.startsWith("tmp:") ? item.designId : item.designId;
      if (item.designId.startsWith("tmp:")) {
        if (!temps.has(item.designId)) return err("unknownDesign", "That temporary design is not in this draft.");
      } else if (!state.designs.some((design) => design.id === id && design.empireId === String(player.num))) {
        return err("unknownDesign", "No such design.");
      }
    }
  }
  return null;
}

function checkNewDesign(state: GameState, player: PlayerState, tempId: string, design: ShipDesign, temps: ReadonlySet<string>, rules: TurnContext["rules"]): ValidationMessage | null {
  if (!tempId.startsWith("tmp:") || temps.has(tempId)) return err("badTempId", "A new design needs a fresh tmp: id.");
  return checkDesign(state, player, design, rules, false);
}

function checkUpdateDesign(state: GameState, player: PlayerState, op: Extract<OrderOp, { op: "updateDesign" }>, rules: TurnContext["rules"]): ValidationMessage | null {
  const current = ownDesign(state, player, op.designId);
  if (!current) return err("unknownDesign", "No such design.");
  if (current.version !== op.version) return err("designLocked", "That design changed since this order was written.");
  if (designInUse(state, op.designId)) return err("designLocked", "A design that has been built cannot be edited.");
  return checkDesign(state, player, op.design, rules, true);
}

function checkCopy(state: GameState, player: PlayerState, designId: string, tempId: string, temps: ReadonlySet<string>, rules: TurnContext["rules"]): ValidationMessage | null {
  const source = ownDesign(state, player, designId);
  if (!source) return err("unknownDesign", "No such design.");
  if (!tempId.startsWith("tmp:") || temps.has(tempId)) return err("badTempId", "A copied design needs a fresh tmp: id.");
  const count = state.designs.filter((design) => design.empireId === String(player.num) && design.kind === source.kind).length;
  if (count >= designCap(rules.designConfig, source.kind, player.research.level.construction)) return err("designCap", "Design limit reached.");
  return null;
}

function checkDelete(state: GameState, player: PlayerState, designId: string, confirm: boolean): ValidationMessage | null {
  if (!ownDesign(state, player, designId)) return err("unknownDesign", "No such design.");
  if (designInUse(state, designId) && !confirm) return err("designInUse", "Ships of this design exist. Confirm to destroy them.");
  return null;
}

function checkDesign(state: GameState, player: PlayerState, design: ShipDesign, rules: TurnContext["rules"], updating: boolean): ValidationMessage | null {
  const siblings = state.designs.filter((item) => item.empireId === String(player.num) && item.id !== design.id).map((item) => item.name);
  const count = state.designs.filter((item) => item.empireId === String(player.num) && item.kind === design.kind).length;
  const cap = designCap(rules.designConfig, design.kind, player.research.level.construction);
  const messages = validateDesignFull(design, rules.registry, designContext(player), rules.designConfig, {
    siblingNames: siblings,
    limitReached: !updating && count >= cap,
  });
  const validity = designValidity(messages);
  if (!validity.valid) return err("designInvalid", validity.errors[0]?.message ?? "That design is not legal.");
  return null;
}

function checkPlan(player: PlayerState, plan: PlayerState["battlePlans"][number], creating: boolean): ValidationMessage | null {
  const errors = validatePlan(plan, { maxTargets: defaultBattleConfig.plans.maxTargets, boardWidth: defaultBattleConfig.board.width });
  if (errors.length > 0) return err("badPlan", errors[0] ?? "That battle plan is not legal.");
  if (creating && player.battlePlans.length >= defaultBattleConfig.plans.maxPerPlayer) return err("planLimit", "Battle plan limit reached.");
  if (creating && player.battlePlans.some((item) => item.id === plan.id)) return err("badPlan", "That battle plan id is already used.");
  if (!creating && !player.battlePlans.some((item) => item.id === plan.id)) return err("badPlan", "No such battle plan.");
  return null;
}

function checkRelation(state: GameState, player: PlayerState, other: number, relation: string): ValidationMessage | null {
  if (!RELATIONS.has(relation)) return err("badRelation", "Relation must be friend, neutral, or enemy.");
  if (other === player.num || !state.players.some((item) => item.num === other)) return err("unknownPlayer", "No such player.");
  const locked = state.initialDiplomacy.relations.some((row) => row.from === player.num && row.to === other && row.locked);
  if (locked) return err("lockedRelation", "A team relation cannot be changed.");
  return null;
}

function checkMessage(state: GameState, player: PlayerState, to: number | "all", text: string, max: number): ValidationMessage | null {
  if (typeof text !== "string" || text.length === 0 || text.length > max) return err("messageTooLong", `Message must be 1 to ${max} characters.`);
  if (to !== "all" && (to === player.num || !state.players.some((item) => item.num === to))) return err("unknownPlayer", "No such player.");
  return null;
}

function ownedPlanet(state: GameState, player: PlayerState, planetId: string): ValidationMessage | null {
  const planet = state.planets.find((item) => item.id === planetId);
  if (!planet) return err("unknownPlanet", "No such planet.");
  if (planet.owner !== player.num) return err("notOwner", "That planet is not yours.");
  return null;
}

function targetPlanet(state: GameState, planetId: string | null): ValidationMessage | null {
  if (planetId === null) return null;
  return state.planets.some((planet) => planet.id === planetId) ? null : err("unknownPlanet", "No such planet.");
}

function ownedFleet(state: GameState, player: PlayerState, fleetId: string): ValidationMessage | null {
  const fleet = state.fleets.find((item) => item.id === fleetId);
  if (!fleet) return err("unknownFleet", "No such fleet.");
  if (fleet.owner !== player.num) return err("notOwner", "That fleet is not yours.");
  return null;
}

function ownDesign(state: GameState, player: PlayerState, designId: string): ShipDesign | undefined {
  return state.designs.find((design) => design.id === designId && design.empireId === String(player.num));
}

function designInUse(state: GameState, designId: string): boolean {
  if (state.fleets.some((fleet) => fleet.tokens.some((token) => token.designId === designId && token.quantity > 0))) return true;
  return state.planets.some((planet) => planet.starbase?.designId === designId);
}

function destroyDesign(state: GameState, designId: string): void {
  for (const fleet of state.fleets) fleet.tokens = fleet.tokens.filter((token) => token.designId !== designId);
  state.fleets = state.fleets.filter((fleet) => fleet.tokens.length > 0);
  for (const planet of state.planets) {
    if (planet.starbase?.designId === designId) planet.starbase = null;
    planet.queue = planet.queue.filter((item) => !("designId" in item) || item.designId !== designId);
  }
}

function rewriteItem(item: QueueItem, temps: ReadonlyMap<string, string>): QueueItem {
  if ((item.kind === "ship" || item.kind === "starbase") && item.designId.startsWith("tmp:")) {
    return { ...item, designId: temps.get(item.designId) ?? item.designId };
  }
  return { ...item };
}

function stampDesign(design: ShipDesign, id: string, owner: number, year: number, ctx: TurnContext, version = 1): ShipDesign {
  return {
    ...design,
    id,
    empireId: String(owner),
    version,
    createdTurn: year,
    libraryVersion: libraryVersion(ctx.rules.registry),
    ownerKind: "own",
    obsolete: design.obsolete === true,
    slots: design.slots.map((slot) => ({ ...slot })),
  };
}

function designContext(player: PlayerState): DesignContext {
  return {
    techLevels: { ...player.research.level },
    prt: prtOf(player),
    lrts: lrtsOf(player),
    ownedMtParts: [...player.mtPartsOwned],
    raceModifiers: { ...NEUTRAL_MODIFIERS },
  };
}

function checkSplit(
  state: GameState,
  player: PlayerState,
  op: Extract<OrderOp, { op: "splitFleet" }>,
  temps: ReadonlySet<string>,
): ValidationMessage | null {
  const owned = ownedFleet(state, player, op.fleetId);
  if (owned) return owned;
  if (!op.newFleetTempId.startsWith("tmp:") || temps.has(op.newFleetTempId)) return err("badTempId", "A split fleet needs a fresh tmp: id.");
  const fleet = state.fleets.find((item) => item.id === op.fleetId);
  if (!fleet) return err("unknownFleet", "No such fleet.");
  let moving = 0;
  for (const token of op.tokens) {
    const have = fleet.tokens.find((item) => item.designId === token.designId)?.quantity ?? 0;
    if (!Number.isInteger(token.quantity) || token.quantity <= 0 || token.quantity > have) return err("badWaypoint", "Split quantities must fit the fleet.");
    moving += token.quantity;
  }
  const total = fleet.tokens.reduce((sum, token) => sum + token.quantity, 0);
  if (moving <= 0 || moving >= total) return err("badWaypoint", "A split must leave ships in both fleets.");
  return null;
}

function checkSplitAll(
  state: GameState,
  player: PlayerState,
  op: Extract<OrderOp, { op: "splitAll" }>,
  temps: ReadonlySet<string>,
): ValidationMessage | null {
  const owned = ownedFleet(state, player, op.fleetId);
  if (owned) return owned;
  if (!op.tempIdPrefix.startsWith("tmp:") || temps.has(op.tempIdPrefix)) return err("badTempId", "Split-all needs a fresh tmp: prefix.");
  return null;
}

function checkMerge(state: GameState, player: PlayerState, op: Extract<OrderOp, { op: "mergeFleets" }>): ValidationMessage | null {
  const owned = ownedFleet(state, player, op.targetFleetId);
  if (owned) return owned;
  const target = state.fleets.find((item) => item.id === op.targetFleetId);
  if (!target) return err("unknownFleet", "No such fleet.");
  for (const id of op.fleetIds) {
    const problem = ownedFleet(state, player, id);
    if (problem) return problem;
    const fleet = state.fleets.find((item) => item.id === id);
    if (!fleet || fleet.x !== target.x || fleet.y !== target.y) return err("badWaypoint", "Fleets must share a location to merge.");
  }
  return null;
}

function checkTransfer(state: GameState, player: PlayerState, op: Extract<OrderOp, { op: "transferCargo" }>): ValidationMessage | null {
  const owned = ownedFleet(state, player, op.fleetId);
  if (owned) return owned;
  const fleet = state.fleets.find((item) => item.id === op.fleetId);
  if (!fleet) return err("unknownFleet", "No such fleet.");
  if (op.to.planet) {
    const planet = state.planets.find((item) => item.id === op.to.planet);
    if (!planet) return err("unknownPlanet", "No such planet.");
    if (fleet.orbiting !== planet.id) return err("badWaypoint", "The fleet must be orbiting that planet.");
  } else if (op.to.fleet) {
    const other = state.fleets.find((item) => item.id === op.to.fleet);
    if (!other) return err("unknownFleet", "No such fleet.");
    if (other.x !== fleet.x || other.y !== fleet.y) return err("badWaypoint", "Fleets must share a location to transfer cargo.");
  } else return err("missingObject", "Cargo needs a planet or a fleet.");
  return null;
}

function applySplit(ctx: TurnContext, player: PlayerState, op: Extract<OrderOp, { op: "splitFleet" }>, temps: Map<string, string>): void {
  const fleet = ctx.state.fleets.find((item) => item.id === op.fleetId && item.owner === player.num);
  if (!fleet) return;
  const id = `f${ctx.state.nextId.fleet}`;
  ctx.state.nextId.fleet += 1;
  temps.set(op.newFleetTempId, id);
  const tokens = op.tokens.map((token) => {
    const source = fleet.tokens.find((item) => item.designId === token.designId);
    const damaged = source ? Math.min(source.damagedQuantity, token.quantity) : 0;
    if (source) {
      source.quantity -= token.quantity;
      source.damagedQuantity = Math.max(0, source.damagedQuantity - damaged);
    }
    return { designId: token.designId, quantity: token.quantity, damagedQuantity: damaged, damagePerShip: source?.damagePerShip ?? 0 };
  });
  fleet.tokens = fleet.tokens.filter((token) => token.quantity > 0);
  const share = Math.max(0, Math.min(1, op.cargoShare ?? 0));
  const cargo = {
    ironium: Math.trunc(fleet.cargo.ironium * share),
    boranium: Math.trunc(fleet.cargo.boranium * share),
    germanium: Math.trunc(fleet.cargo.germanium * share),
    colonists: Math.trunc(fleet.cargo.colonists * share),
  };
  fleet.cargo.ironium -= cargo.ironium;
  fleet.cargo.boranium -= cargo.boranium;
  fleet.cargo.germanium -= cargo.germanium;
  fleet.cargo.colonists -= cargo.colonists;
  const fuel = Math.trunc(fleet.fuel * share);
  fleet.fuel -= fuel;
  const nums = ctx.state.fleets.filter((item) => item.owner === player.num).map((item) => item.num);
  ctx.state.fleets.push({
    ...fleet,
    id,
    num: (nums.length === 0 ? 0 : Math.max(...nums)) + 1,
    name: fleet.name,
    tokens,
    cargo,
    fuel,
    waypoints: fleet.waypoints.map((waypoint) => ({ ...waypoint, target: { ...waypoint.target }, task: { ...waypoint.task } })),
  });
}

function applySplitAll(ctx: TurnContext, player: PlayerState, op: Extract<OrderOp, { op: "splitAll" }>, temps: Map<string, string>): void {
  const fleet = ctx.state.fleets.find((item) => item.id === op.fleetId && item.owner === player.num);
  if (!fleet) return;
  let index = 0;
  const tokens = fleet.tokens.flatMap((token) => Array.from({ length: token.quantity }, () => ({ ...token, quantity: 1, damagedQuantity: token.damagedQuantity > 0 ? 1 : 0 })));
  const keep = tokens.shift();
  if (!keep) return;
  fleet.tokens = [keep];
  for (const token of tokens) {
    index += 1;
    const tempId = `${op.tempIdPrefix}${index}`;
    applySplit(ctx, player, { op: "splitFleet", fleetId: fleet.id, tokens: [{ designId: token.designId, quantity: 1 }], newFleetTempId: tempId, cargoShare: 0 }, temps);
  }
}

function applyMerge(ctx: TurnContext, player: PlayerState, op: Extract<OrderOp, { op: "mergeFleets" }>): void {
  const target = ctx.state.fleets.find((item) => item.id === op.targetFleetId && item.owner === player.num);
  if (!target) return;
  for (const id of op.fleetIds) {
    if (id === target.id) continue;
    const source = ctx.state.fleets.find((item) => item.id === id && item.owner === player.num);
    if (!source) continue;
    for (const token of source.tokens) {
      const existing = target.tokens.find((item) => item.designId === token.designId);
      if (existing) {
        existing.quantity += token.quantity;
        existing.damagedQuantity += token.damagedQuantity;
      } else target.tokens.push({ ...token });
    }
    target.cargo.ironium += source.cargo.ironium;
    target.cargo.boranium += source.cargo.boranium;
    target.cargo.germanium += source.cargo.germanium;
    target.cargo.colonists += source.cargo.colonists;
    target.fuel += source.fuel;
    source.tokens = [];
  }
  ctx.state.fleets = ctx.state.fleets.filter((fleet) => fleet.tokens.some((token) => token.quantity > 0));
}

function applyTransfer(ctx: TurnContext, player: PlayerState, op: Extract<OrderOp, { op: "transferCargo" }>): void {
  const fleet = ctx.state.fleets.find((item) => item.id === op.fleetId && item.owner === player.num);
  if (!fleet) return;
  if (op.to.planet) {
    const planet = ctx.state.planets.find((item) => item.id === op.to.planet);
    if (!planet) return;
    movePlanetCargo(fleet, planet, op.delta);
    return;
  }
  const other = ctx.state.fleets.find((item) => item.id === op.to.fleet);
  if (!other) return;
  moveFleetCargo(fleet, other, op.delta);
}

function movePlanetCargo(
  fleet: { cargo: { ironium: number; boranium: number; germanium: number; colonists: number }; fuel: number },
  planet: { owner: number | null; population: number; surface: { ironium: number; boranium: number; germanium: number } },
  delta: { i: number; b: number; g: number; colonists: number; fuel: number },
): void {
  shiftAmount(fleet.cargo, "ironium", planet.surface, "ironium", delta.i);
  shiftAmount(fleet.cargo, "boranium", planet.surface, "boranium", delta.b);
  shiftAmount(fleet.cargo, "germanium", planet.surface, "germanium", delta.g);
  if (delta.colonists > 0 && planet.owner !== null) {
    const moved = Math.min(delta.colonists, Math.max(0, planet.population - 1));
    planet.population -= moved;
    fleet.cargo.colonists += moved;
  } else if (delta.colonists < 0) {
    const moved = Math.min(-delta.colonists, fleet.cargo.colonists);
    fleet.cargo.colonists -= moved;
    planet.population += moved;
  }
  fleet.fuel = Math.max(0, fleet.fuel + delta.fuel);
}

function moveFleetCargo(
  fleet: { cargo: { ironium: number; boranium: number; germanium: number; colonists: number }; fuel: number },
  other: { cargo: { ironium: number; boranium: number; germanium: number; colonists: number }; fuel: number },
  delta: { i: number; b: number; g: number; colonists: number; fuel: number },
): void {
  shiftAmount(fleet.cargo, "ironium", other.cargo, "ironium", delta.i);
  shiftAmount(fleet.cargo, "boranium", other.cargo, "boranium", delta.b);
  shiftAmount(fleet.cargo, "germanium", other.cargo, "germanium", delta.g);
  shiftAmount(fleet.cargo, "colonists", other.cargo, "colonists", delta.colonists);
  if (delta.fuel > 0) {
    const moved = Math.min(delta.fuel, other.fuel);
    other.fuel -= moved;
    fleet.fuel += moved;
  } else if (delta.fuel < 0) {
    const moved = Math.min(-delta.fuel, fleet.fuel);
    fleet.fuel -= moved;
    other.fuel += moved;
  }
}

function shiftAmount(
  fleet: Record<string, number>,
  fleetKey: string,
  other: Record<string, number>,
  otherKey: string,
  delta: number,
): void {
  if (delta > 0) {
    const moved = Math.min(delta, other[otherKey] ?? 0);
    other[otherKey] = (other[otherKey] ?? 0) - moved;
    fleet[fleetKey] = (fleet[fleetKey] ?? 0) + moved;
  } else if (delta < 0) {
    const moved = Math.min(-delta, fleet[fleetKey] ?? 0);
    fleet[fleetKey] = (fleet[fleetKey] ?? 0) - moved;
    other[otherKey] = (other[otherKey] ?? 0) + moved;
  }
}

function err(code: string, message: string): ValidationMessage {
  return { severity: "error", code, message };
}
