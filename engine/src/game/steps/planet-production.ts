import type { PlanetState, PlayerState, QueueItem } from "@jason-stars/contracts";
import {
  allocatePartial,
  defenseCap,
  maxInstallations,
  nextPopulation,
  planetHab,
  planetMaxPopulation,
  researchShare,
  resourcesPerYear,
  scaleCost,
  type Cost,
} from "../formulas/economy.js";
import { buildsInstallations, defenseCostFactor, factoryGermanium, ilTransportResources, raceNumber } from "../race-rules.js";
import { emit, type TurnContext } from "../context.js";
import { designById, designCostOf, dockCapacity, hullMass, orderedFleets, spawnFleet } from "../fleets.js";
import { NEUTRAL_MODIFIERS } from "../../design/availability.js";
import { designValidity, validateDesignFull } from "../../design/validate.js";
import { lrtsOf, prtOf, canAlchemy } from "../race-rules.js";
import { launchPacket } from "./packets.js";
import { alchemyOnce, autoTerraformTarget, terraformCost, terraformOnce } from "./terraform.js";

type Funds = Cost & { ironium: number };

/** Step 15. Resources, the research split, and the production queue. */
export function planetProduction(ctx: TurnContext): void {
  const economy = ctx.rules.gameConfig.economy;
  for (const player of ctx.state.players) ctx.researchPool.set(player.num, 0);
  const empireResources = new Map<number, number>();
  const planets = [...ctx.state.planets].sort((left, right) => left.id.localeCompare(right.id));
  for (const planet of planets) {
    if (planet.owner === null || planet.population <= 0) continue;
    const player = ctx.state.players.find((item) => item.num === planet.owner);
    if (!player || player.status !== "active") continue;
    const spec = planet.starbase ? ctx.specs.get(planet.starbase.designId) : undefined;
    const maxPop = planetMaxPopulation(player, planet, spec?.utility.maxPopulation ?? 0, economy);
    const resources = resourcesPerYear(player, planet, maxPop, economy);
    empireResources.set(player.num, (empireResources.get(player.num) ?? 0) + resources);
    const reserved = planet.leftoverToResearch ? 0 : researchShare(resources, player.research.budgetPct);
    let available = resources - reserved;
    const funds: Funds = {
      resources: available,
      ironium: planet.surface.ironium,
      boranium: planet.surface.boranium,
      germanium: planet.surface.germanium,
    };
    const built = runQueue(ctx, player, planet, funds, maxPop);
    planet.surface = { ironium: funds.ironium, boranium: funds.boranium, germanium: funds.germanium };
    planet.queue = built.queue;
    const leftover = funds.resources;
    const toResearch = reserved + leftover;
    ctx.researchPool.set(player.num, (ctx.researchPool.get(player.num) ?? 0) + toResearch);
    if (built.changed) {
      emit(ctx, "production", [player.num], { planetId: planet.id, resources, research: toResearch });
    }
  }
  addTransportResources(ctx, empireResources);
}

function addTransportResources(ctx: TurnContext, empireResources: Map<number, number>): void {
  const economy = ctx.rules.gameConfig.economy;
  for (const player of [...ctx.state.players].sort((left, right) => left.num - right.num)) {
    if (player.status !== "active" || !ilTransportResources(player)) continue;
    const col = Math.max(1, raceNumber(player, "col", 10));
    let produced = 0;
    for (const fleet of orderedFleets(ctx.state)) {
      if (fleet.owner !== player.num || fleet.cargo.colonists <= 0) continue;
      const output = Math.trunc(fleet.cargo.colonists / (col * 100));
      produced += Math.trunc(output * economy.ilTransportOutput);
    }
    const cap = Math.trunc((empireResources.get(player.num) ?? 0) * economy.ilTransportCap);
    const added = Math.min(produced, cap);
    if (added <= 0) continue;
    ctx.researchPool.set(player.num, (ctx.researchPool.get(player.num) ?? 0) + added);
  }
}

function runQueue(
  ctx: TurnContext,
  player: PlayerState,
  planet: PlanetState,
  funds: Funds,
  maxPop: number,
): { queue: QueueItem[]; changed: boolean } {
  const queue = planet.queue.map((item) => {
    const copy = { ...item };
    if (item.allocated) copy.allocated = { ...item.allocated };
    else delete copy.allocated;
    return copy;
  });
  let changed = false;
  const next: QueueItem[] = [];
  for (let index = 0; index < queue.length; index += 1) {
    const item = queue[index];
    if (!item) continue;
    if (!buildsInstallations(player) && installationKind(item.kind)) {
      emit(ctx, "orderSkipped", [player.num], { planetId: planet.id, code: "arInstallations" });
      continue;
    }
    if (!supported(item.kind)) {
      next.push(item, ...queue.slice(index + 1));
      break;
    }
    const outcome = buildItem(ctx, player, planet, item, funds, maxPop);
    changed = changed || outcome.built > 0 || outcome.partial;
    if (outcome.partialItem) next.push(outcome.partialItem);
    if (outcome.keep) next.push(outcome.keep);
    if (outcome.stop) {
      next.push(...queue.slice(index + 1));
      break;
    }
  }
  return { queue: next, changed };
}

function buildItem(
  ctx: TurnContext,
  player: PlayerState,
  planet: PlanetState,
  item: QueueItem,
  funds: Funds,
  maxPop: number,
): { keep?: QueueItem; partialItem?: QueueItem; stop: boolean; built: number; partial: boolean } {
  const economy = ctx.rules.gameConfig.economy;
  const auto = item.kind.startsWith("auto");
  const cap = buildCap(player, planet, item, maxPop, economy);
  let quantity = auto ? cap : Math.min(item.quantity, cap);
  if (!auto && item.quantity > cap) quantity = cap;
  if (quantity <= 0) return { stop: false, built: 0, partial: false };
    const terraform = autoTerraformTarget(item);
    if (terraform || item.kind === "alchemy" || item.kind === "autoAlchemy" || item.kind === "packet" || item.kind === "autoPackets") {
      return buildSpecial(ctx, player, planet, item, funds);
    }
    if (item.kind === "ship" || item.kind === "starbase") {
      const design = designById(ctx.state, item.designId);
      if (!design || !designLegal(ctx, player, design)) {
        emit(ctx, "productionBlocked", [player.num], { planetId: planet.id, designId: item.designId, reason: "tech" });
        return { keep: item, stop: true, built: 0, partial: false };
      }
    }
    if (item.kind === "ship") {
      const dock = dockCapacity(ctx, planet);
    const mass = hullMass(ctx, item.designId);
    if (dock === 0 || (dock > 0 && mass > dock)) {
      emit(ctx, "productionBlocked", [player.num], { planetId: planet.id, designId: item.designId, reason: "dock" });
      return { keep: item, stop: true, built: 0, partial: false };
    }
  }
  const cost = itemCost(ctx, player, item, economy);
  let paid: Cost = item.allocated ? { ...item.allocated } : { resources: 0, ironium: 0, boranium: 0, germanium: 0 };
  let built = 0;
  while (quantity > 0) {
    const have = addCost(funds, paid);
    const affordable = divideCost(have, cost);
    if (affordable > 0) {
      const n = Math.min(quantity, affordable);
      const spent = scaleCost(cost, n);
      funds.resources = have.resources - spent.resources;
      funds.ironium = have.ironium - spent.ironium;
      funds.boranium = have.boranium - spent.boranium;
      funds.germanium = have.germanium - spent.germanium;
      paid = { resources: 0, ironium: 0, boranium: 0, germanium: 0 };
      built += n;
      quantity -= n;
      applyBuilt(planet, item.kind, n);
      finishShip(ctx, player, planet, item, n);
      if (item.kind === "starbase") finishStarbase(ctx, player, planet, item);
      continue;
    }
    if (auto && mineralShort(cost, have)) {
      return { keep: item, stop: false, built, partial: false };
    }
    paid = allocatePartial(cost, have);
    subtractCost(funds, paid);
    break;
  }
  if (quantity <= 0) {
    if (auto) return { keep: withoutAllocated(item), stop: false, built, partial: false };
    return { stop: false, built, partial: false };
  }
  if (auto) {
    const concrete = concreteOf(item.kind);
    if (concrete && paid.resources + paid.ironium + paid.boranium + paid.germanium > 0) {
      return {
        partialItem: { kind: concrete, quantity: 1, allocated: paid },
        keep: item,
        stop: true,
        built,
        partial: true,
      };
    }
    return { keep: item, stop: true, built, partial: false };
  }
  return {
    keep: withProgress(item, Math.max(1, item.quantity - built), paid),
    stop: true,
    built,
    partial: true,
  };
}

function applyBuilt(planet: PlanetState, kind: QueueItem["kind"], count: number): void {
  if (kind === "mines" || kind === "autoMines") planet.mines += count;
  else if (kind === "factories" || kind === "autoFactories") planet.factories += count;
  else if (kind === "defenses" || kind === "autoDefenses") planet.defenses += count;
  else   if (kind === "scanner") planet.scanner = true;
}

function finishShip(ctx: TurnContext, player: PlayerState, planet: PlanetState, item: QueueItem, count: number): void {
  if (item.kind !== "ship" || count <= 0) return;
  const design = designById(ctx.state, item.designId);
  if (!design || design.kind !== "ship") return;
  spawnFleet(ctx, planet, player.num, design, count);
  emit(ctx, "shipsBuilt", [player.num], { planetId: planet.id, designId: design.id, quantity: count });
}

function finishStarbase(ctx: TurnContext, player: PlayerState, planet: PlanetState, item: QueueItem): void {
  if (item.kind !== "starbase") return;
  const design = designById(ctx.state, item.designId);
  if (!design || design.kind !== "starbase") return;
  planet.starbase = { designId: design.id, damage: 0 };
  emit(ctx, "starbaseBuilt", [player.num], { planetId: planet.id, designId: design.id });
}

function buildCap(player: PlayerState, planet: PlanetState, item: QueueItem, maxPop: number, economy: TurnContext["rules"]["gameConfig"]["economy"]): number {
  const hab = planetHab(player, planet);
  const future = Math.min(maxPop, Math.max(planet.population, nextPopulation(player, planet, maxPop, economy)));
  if (item.kind === "autoMines") {
    const cap = Math.max(1, Math.min(Math.trunc((maxPop * raceNumber(player, "mop", 10)) / 10000), maxInstallations(raceNumber(player, "mop", 10), future)));
    return Math.max(0, cap - planet.mines);
  }
  if (item.kind === "mines") return Math.max(0, Math.trunc((maxPop * raceNumber(player, "mop", 10)) / 10000) - planet.mines);
  if (item.kind === "autoFactories") {
    const cap = Math.max(1, Math.min(Math.trunc((maxPop * raceNumber(player, "fop", 10)) / 10000), maxInstallations(raceNumber(player, "fop", 10), future)));
    return Math.max(0, cap - planet.factories);
  }
  if (item.kind === "factories") return Math.max(0, Math.trunc((maxPop * raceNumber(player, "fop", 10)) / 10000) - planet.factories);
  if (item.kind === "autoDefenses") {
    const cap = Math.min(defenseCap(hab, economy), Math.trunc((future + economy.autoDefenseColonists - 1) / economy.autoDefenseColonists));
    return Math.max(0, cap - planet.defenses);
  }
  if (item.kind === "defenses") return Math.max(0, defenseCap(hab, economy) - planet.defenses);
  if (item.kind === "scanner") return planet.scanner ? 0 : 1;
  if (item.kind === "starbase") return 1;
  if (item.kind === "ship") return item.quantity;
  if (item.kind === "terraform" || item.kind === "alchemy" || item.kind === "packet") return item.quantity;
  if (item.kind === "autoMaxTerraform" || item.kind === "autoMinTerraform" || item.kind === "autoAlchemy" || item.kind === "autoPackets") return 50;
  return 0;
}

function itemCost(ctx: TurnContext, player: PlayerState, item: QueueItem, economy: TurnContext["rules"]["gameConfig"]["economy"]): Cost {
  if (item.kind === "mines" || item.kind === "autoMines") {
    return { resources: raceNumber(player, "mcost", 5), ironium: 0, boranium: 0, germanium: 0 };
  }
  if (item.kind === "factories" || item.kind === "autoFactories") {
    return { resources: raceNumber(player, "fcost", 10), ironium: 0, boranium: 0, germanium: factoryGermanium(player, economy) };
  }
  if (item.kind === "defenses" || item.kind === "autoDefenses") return scaleCost(economy.defenseCost, defenseCostFactor(player, economy));
  if (item.kind === "scanner") return { ...economy.scannerCost };
  if (item.kind === "ship" || item.kind === "starbase") return designCostOf(ctx, item.designId);
  return { resources: 0, ironium: 0, boranium: 0, germanium: 0 };
}

function supported(kind: QueueItem["kind"]): boolean {
  return (
    kind === "mines" ||
    kind === "factories" ||
    kind === "defenses" ||
    kind === "scanner" ||
    kind === "autoMines" ||
    kind === "autoFactories" ||
    kind === "autoDefenses" ||
    kind === "ship" ||
    kind === "starbase" ||
    kind === "terraform" ||
    kind === "autoMaxTerraform" ||
    kind === "autoMinTerraform" ||
    kind === "alchemy" ||
    kind === "autoAlchemy" ||
    kind === "packet" ||
    kind === "autoPackets"
  );
}

function installationKind(kind: QueueItem["kind"]): boolean {
  return kind === "mines" || kind === "factories" || kind === "defenses" || kind === "scanner" || kind === "autoMines" || kind === "autoFactories" || kind === "autoDefenses";
}

function buildSpecial(
  ctx: TurnContext,
  player: PlayerState,
  planet: PlanetState,
  item: QueueItem,
  funds: Funds,
): { keep?: QueueItem; partialItem?: QueueItem; stop: boolean; built: number; partial: boolean } {
  const terraform = autoTerraformTarget(item);
  if (terraform) {
    const cost = terraformCost(ctx, player);
    let built = 0;
    const limit = terraform === "once" ? item.quantity : 50;
    const towardIdeal = terraform !== "min";
    while (built < limit && funds.resources >= cost) {
      if (!terraformOnce(ctx, player, planet, towardIdeal)) break;
      funds.resources -= cost;
      built += 1;
    }
    if (terraform === "once" && built < item.quantity) return { keep: withProgress(item, item.quantity - built, item.allocated ?? { resources: 0, ironium: 0, boranium: 0, germanium: 0 }), stop: true, built, partial: built > 0 };
    if (terraform !== "once") return { keep: item, stop: false, built, partial: false };
    return { stop: false, built, partial: false };
  }
  if (item.kind === "alchemy" || item.kind === "autoAlchemy") {
    if (!canAlchemy(player)) {
      emit(ctx, "orderSkipped", [player.num], { planetId: planet.id, code: "alchemy" });
      return { stop: false, built: 0, partial: false };
    }
    const limit = item.kind === "autoAlchemy" ? 50 : item.quantity;
    let built = 0;
    while (built < limit && alchemyOnce(ctx, player, planet, funds)) built += 1;
    if (item.kind === "autoAlchemy") return { keep: item, stop: false, built, partial: false };
    if (built < item.quantity) return { keep: withProgress(item, item.quantity - built, item.allocated ?? { resources: 0, ironium: 0, boranium: 0, germanium: 0 }), stop: true, built, partial: built > 0 };
    return { stop: false, built, partial: false };
  }
  if (item.kind === "packet" || item.kind === "autoPackets") {
    planet.surface.ironium = funds.ironium;
    planet.surface.boranium = funds.boranium;
    planet.surface.germanium = funds.germanium;
    if (item.kind === "packet") {
      const launched = launchPacket(ctx, planet, player.num, item.mix, item.quantity);
      funds.ironium = planet.surface.ironium;
      funds.boranium = planet.surface.boranium;
      funds.germanium = planet.surface.germanium;
      if (!launched) return { keep: item, stop: true, built: 0, partial: false };
      return { stop: false, built: 1, partial: false };
    }
    let built = 0;
    while (built < 20 && launchPacket(ctx, planet, player.num, "mixed", 100)) built += 1;
    funds.ironium = planet.surface.ironium;
    funds.boranium = planet.surface.boranium;
    funds.germanium = planet.surface.germanium;
    return { keep: item, stop: built === 0, built, partial: false };
  }
  return { keep: item, stop: true, built: 0, partial: false };
}

function designLegal(ctx: TurnContext, player: PlayerState, design: NonNullable<ReturnType<typeof designById>>): boolean {
  const messages = validateDesignFull(
    design,
    ctx.rules.registry,
    {
      techLevels: { ...player.research.level },
      prt: prtOf(player),
      lrts: lrtsOf(player),
      ownedMtParts: [...player.mtPartsOwned],
      raceModifiers: { ...NEUTRAL_MODIFIERS },
    },
    ctx.rules.designConfig,
  );
  return designValidity(messages).valid;
}

function withProgress(item: QueueItem, quantity: number, allocated: Cost): QueueItem {
  const next = { ...item, quantity } as QueueItem;
  if (allocated.resources + allocated.ironium + allocated.boranium + allocated.germanium > 0) next.allocated = { ...allocated };
  else delete next.allocated;
  return next;
}

function withoutAllocated(item: QueueItem): QueueItem {
  const copy = { ...item };
  delete copy.allocated;
  return copy;
}

function concreteOf(kind: QueueItem["kind"]): "mines" | "factories" | "defenses" | null {
  if (kind === "autoMines") return "mines";
  if (kind === "autoFactories") return "factories";
  if (kind === "autoDefenses") return "defenses";
  return null;
}

function addCost(funds: Funds, paid: Cost): Cost {
  return {
    resources: funds.resources + paid.resources,
    ironium: funds.ironium + paid.ironium,
    boranium: funds.boranium + paid.boranium,
    germanium: funds.germanium + paid.germanium,
  };
}

function addCostInto(funds: Funds, paid: Cost): void {
  funds.resources += paid.resources;
  funds.ironium += paid.ironium;
  funds.boranium += paid.boranium;
  funds.germanium += paid.germanium;
}

function subtractCost(funds: Funds, cost: Cost): void {
  funds.resources -= cost.resources;
  funds.ironium -= cost.ironium;
  funds.boranium -= cost.boranium;
  funds.germanium -= cost.germanium;
}

function divideCost(have: Cost, cost: Cost): number {
  const part = (need: number, got: number) => (need > 0 ? Math.trunc(got / need) : Number.POSITIVE_INFINITY);
  const n = Math.min(part(cost.resources, have.resources), part(cost.ironium, have.ironium), part(cost.boranium, have.boranium), part(cost.germanium, have.germanium));
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

function mineralShort(cost: Cost, have: Cost): boolean {
  return (cost.ironium > 0 && have.ironium < cost.ironium) || (cost.boranium > 0 && have.boranium < cost.boranium) || (cost.germanium > 0 && have.germanium < cost.germanium);
}
