import type { CollisionWorld } from "../../events/collision.js";
import {
  applyCollision,
  collisionDue,
  eligibleCollisionWorlds,
  pickCollisionTarget,
  scheduleCollision,
} from "../../events/collision.js";
import { defaultEventsConfig } from "../../events/config.js";
import { discoverMineral } from "../../events/discovery.js";
import { dropExpired, spawnHazards } from "../../events/hazards.js";
import {
  asteroidImpactMessage,
  asteroidWarningMessage,
  cometStrikeMessage,
  hazardGoneMessage,
  mineralDiscoveryMessage,
  planetaryChangeMessage,
  wormholeCollapsedMessage,
} from "../../events/messages.js";
import { eventStream } from "../../events/streams.js";
import { collapseWormholes, spawnWormholes, wormholeStreams } from "../../events/wormholes.js";
import { cometDue, cometTargetEligible, planetaryChangeDue, planetaryTargetEligible } from "../../events/yearly.js";
import { ATTRIBUTE_MAX, ATTRIBUTE_MIN } from "@jason-stars/contracts";
import { emit, type TurnContext } from "../context.js";
import { playerByNum } from "../fleets.js";
import { ilEnvironmentRoll, livesOnStarbases } from "../race-rules.js";
import { raceCentre, spaceOf } from "../space.js";

const MINERALS = ["ironium", "boranium", "germanium"] as const;
const AXES = ["grav", "temp", "rad"] as const;

/** Step 20. Random events in the fixed sub-order, then the Inner Strength environment roll. */
export function randomEvents(ctx: TurnContext): void {
  dropExpiredHazards(ctx);
  spawnYearHazards(ctx);
  collapseYearWormholes(ctx);
  spawnYearWormholes(ctx);
  asteroidCollision(ctx);
  cometStrike(ctx);
  planetaryChange(ctx);
  mineralDiscovery(ctx);
  ilEnvironment(ctx);
}

function dropExpiredHazards(ctx: TurnContext): void {
  const before = ctx.state.hazards;
  ctx.state.hazards = dropExpired(before, ctx.state.year);
  for (const hazard of before) {
    if (ctx.state.hazards.some((item) => item.id === hazard.id)) continue;
    const message = hazardGoneMessage({ kindLabel: hazard.kind, x: hazard.x, y: hazard.y });
    emit(ctx, message.type, "all", { hazardId: hazard.id, text: message.text });
  }
}

function spawnYearHazards(ctx: TurnContext): void {
  const spawned = spawnHazards({
    gameSeed: String(ctx.state.gameSeed),
    year: ctx.state.year,
    edge: ctx.state.size.x,
    hazards: ctx.state.hazards,
    nextHazardId: nextHazardId(ctx),
    settings: ctx.state.randomEvents,
    homeworlds: ctx.state.planets.filter((planet) => planet.homeworld),
    config: defaultEventsConfig,
  });
  ctx.state.hazards = spawned.hazards;
}

function collapseYearWormholes(ctx: TurnContext): void {
  const streams = wormholeStreams(String(ctx.state.gameSeed), ctx.state.year);
  const before = ctx.state.wormholes;
  const result = collapseWormholes({ pairs: before, rng: streams.collapse, config: defaultEventsConfig });
  ctx.state.wormholes = result.pairs;
  for (const id of result.collapsed) {
    const pair = before.find((item) => item.id === id);
    const message = wormholeCollapsedMessage({ x: pair?.a.x ?? 0, y: pair?.a.y ?? 0 });
    emit(ctx, message.type, "all", { wormholeId: id, text: message.text });
  }
}

function spawnYearWormholes(ctx: TurnContext): void {
  const streams = wormholeStreams(String(ctx.state.gameSeed), ctx.state.year);
  const spawned = spawnWormholes({
    pairs: ctx.state.wormholes,
    edge: ctx.state.size.x,
    planets: ctx.state.planets,
    homeworlds: ctx.state.planets.filter((planet) => planet.homeworld),
    settings: ctx.state.randomEvents,
    config: defaultEventsConfig,
    countRng: streams.spawn,
    placeRng: streams.place,
    nextId: nextWormholeId(ctx),
  });
  ctx.state.wormholes = spawned.pairs;
}

function asteroidCollision(ctx: TurnContext): void {
  const due = ctx.state.scheduledEvents.filter((event) => event.kind === "asteroidCollision" && event.impactYear === ctx.state.year);
  for (const event of due) {
    const planet = ctx.state.planets.find((item) => item.id === event.planetId);
    if (!planet) continue;
    const owner = planet.owner === null ? undefined : playerByNum(ctx.state, planet.owner);
    const world = collisionWorld(ctx, planet.id);
    if (!world) continue;
    const rng = eventStream(`${ctx.state.gameSeed}:${ctx.state.year}:events:asteroidCollision:${planet.id}`);
    const before = { population: planet.population, factories: planet.factories, mines: planet.mines, defenses: planet.defenses };
    const after = applyCollision(world, rng, defaultEventsConfig);
    planet.population = after.population;
    planet.factories = after.factories;
    planet.mines = after.mines;
    planet.defenses = after.defenses;
    planet.surface = { ...after.surface };
    planet.conc = { ...after.concentration };
    const message = asteroidImpactMessage({
      planet: planet.name,
      popKilled: Math.max(0, before.population - planet.population),
      factoryLoss: Math.max(0, before.factories - planet.factories),
      mineLoss: Math.max(0, before.mines - planet.mines),
      defenseLoss: Math.max(0, before.defenses - planet.defenses),
      ironKt: planet.surface.ironium - world.surface.ironium,
      boronKt: planet.surface.boranium - world.surface.boranium,
      germaniumKt: planet.surface.germanium - world.surface.germanium,
      ironConc: planet.conc.ironium,
      boronConc: planet.conc.boranium,
      germaniumConc: planet.conc.germanium,
    });
    emit(ctx, message.type, owner ? [owner.num] : "all", { planetId: planet.id, text: message.text });
  }
  ctx.state.scheduledEvents = ctx.state.scheduledEvents.filter((event) => event.impactYear !== ctx.state.year);
  const rng = eventStream(`${ctx.state.gameSeed}:${ctx.state.year}:events:asteroidCollision`);
  if (!collisionDue({ year: ctx.state.year, startYear: ctx.rules.gameConfig.startYear, rng, settings: ctx.state.randomEvents, config: defaultEventsConfig })) {
    return;
  }
  const worlds = eligibleCollisionWorlds(
    ctx.state.planets.map((planet) => collisionWorld(ctx, planet.id)).filter((world): world is CollisionWorld => world !== null),
    ctx.state.year,
    defaultEventsConfig,
  );
  const target = pickCollisionTarget(worlds, rng, defaultEventsConfig);
  if (!target) return;
  const scheduled = scheduleCollision(target.id, ctx.state.year, defaultEventsConfig);
  ctx.state.scheduledEvents.push({
    id: `collision-${scheduled.impactYear}-${target.id}`,
    kind: "asteroidCollision",
    planetId: target.id,
    scheduledYear: scheduled.scheduledYear,
    impactYear: scheduled.impactYear,
  });
  const planet = ctx.state.planets.find((item) => item.id === target.id);
  if (planet) {
    const audience = new Set<number>();
    if (planet.owner !== null) audience.add(planet.owner);
    for (const fleet of ctx.state.fleets) {
      if (fleet.orbiting === planet.id) audience.add(fleet.owner);
    }
    if (audience.size > 0) {
      const message = asteroidWarningMessage({ planet: planet.name, years: defaultEventsConfig.asteroidCollision.warnYears });
      emit(ctx, message.type, [...audience].sort((left, right) => left - right), { planetId: planet.id, text: message.text });
    }
  }
}

function cometStrike(ctx: TurnContext): void {
  const rng = eventStream(`${ctx.state.gameSeed}:${ctx.state.year}:events:cometStrike`);
  if (!cometDue({ year: ctx.state.year, startYear: ctx.rules.gameConfig.startYear, rng, settings: ctx.state.randomEvents, config: defaultEventsConfig })) {
    return;
  }
  const planets = [...ctx.state.planets].sort((left, right) => left.id.localeCompare(right.id));
  if (planets.length === 0) return;
  const planet = planets[Math.floor(rng() * planets.length)];
  if (!planet) return;
  const world = {
    owned: planet.owner !== null,
    colonizedYear: planet.settledYear,
    colonists: planet.population,
  };
  if (!cometTargetEligible(world, ctx.state.year, defaultEventsConfig)) return;
  applyComet(ctx, planet.id, rng);
}

function planetaryChange(ctx: TurnContext): void {
  const rng = eventStream(`${ctx.state.gameSeed}:${ctx.state.year}:events:planetaryChange`);
  if (!planetaryChangeDue({ year: ctx.state.year, rng, settings: ctx.state.randomEvents, config: defaultEventsConfig })) return;
  const planets = [...ctx.state.planets].sort((left, right) => left.id.localeCompare(right.id));
  if (planets.length === 0) return;
  const planet = planets[Math.floor(rng() * planets.length)];
  if (!planet) return;
  const eligible = planetaryTargetEligible(
    { owned: planet.owner !== null, colonizedYear: planet.settledYear, colonists: planet.population },
    ctx.state.year,
    defaultEventsConfig,
  );
  if (!eligible) return;
  const axis = AXES[Math.floor(rng() * AXES.length)] ?? "grav";
  let amount = Math.floor(rng() * 3) + 3;
  if (amount === 3) amount += Math.floor(rng() * 3) + 3;
  if (rng() >= 0.5) amount = -amount;
  planet.env[axis] = clamp(planet.env[axis] + amount);
  planet.baseEnv[axis] = clamp(planet.baseEnv[axis] + amount);
  planet.terraformedDelta[axis] = planet.env[axis] - planet.baseEnv[axis];
  planet.queue = planet.queue.filter((item) => item.kind.startsWith("auto"));
  const message = planetaryChangeMessage({ planet: planet.name, axis, amount });
  emit(ctx, message.type, planet.owner === null ? "all" : [planet.owner], { planetId: planet.id, text: message.text });
}

function mineralDiscovery(ctx: TurnContext): void {
  const planets = [...ctx.state.planets].sort((left, right) => left.id.localeCompare(right.id));
  for (const planet of planets) {
    if (planet.owner === null) continue;
    const rng = eventStream(`${ctx.state.gameSeed}:${ctx.state.year}:events:mineralDiscovery:${planet.id}`);
    const beforeConc = { ...planet.conc };
    const beforeSurface = { ...planet.surface };
    const found = discoverMineral({
      world: { owned: true, surface: { ...planet.surface }, concentration: { ...planet.conc } },
      year: ctx.state.year,
      startYear: ctx.rules.gameConfig.startYear,
      rng,
      settings: ctx.state.randomEvents,
      config: defaultEventsConfig,
    });
    if (!found) continue;
    const mineral = MINERALS.find((name) => found.surface[name] !== beforeSurface[name]) ?? "ironium";
    planet.surface = { ...found.surface };
    planet.conc = { ...found.concentration };
    const message = mineralDiscoveryMessage({
      planet: planet.name,
      mineral,
      from: beforeConc[mineral],
      to: planet.conc[mineral],
      kt: planet.surface[mineral] - beforeSurface[mineral],
    });
    emit(ctx, message.type, [planet.owner], { planetId: planet.id, mineral, text: message.text });
  }
}

function ilEnvironment(ctx: TurnContext): void {
  const rng = eventStream(`${ctx.state.gameSeed}:${ctx.state.year}:events:ilEnvironment`);
  const planets = [...ctx.state.planets].sort((left, right) => left.id.localeCompare(right.id));
  for (const planet of planets) {
    if (planet.owner === null) continue;
    const player = playerByNum(ctx.state, planet.owner);
    if (!player || !ilEnvironmentRoll(player)) continue;
    if (rng() >= spaceOf(ctx).ilEnvChance) continue;
    const centre = raceCentre(player);
    const axis = AXES[Math.floor(rng() * AXES.length)] ?? "grav";
    const index = AXES.indexOf(axis);
    if (centre.immune[index]) continue;
    const ideal = centre[axis];
    const direction = ideal === planet.baseEnv[axis] ? 0 : ideal > planet.baseEnv[axis] ? 1 : -1;
    if (direction === 0) continue;
    planet.baseEnv[axis] = clamp(planet.baseEnv[axis] + direction * spaceOf(ctx).terraform.click);
    planet.env[axis] = clamp(planet.env[axis] + direction * spaceOf(ctx).terraform.click);
    planet.terraformedDelta[axis] = planet.env[axis] - planet.baseEnv[axis];
    emit(ctx, "ilEnvironment", [player.num], { planetId: planet.id, axis });
  }
}

function applyComet(ctx: TurnContext, planetId: string, rng: () => number): void {
  const planet = ctx.state.planets.find((item) => item.id === planetId);
  if (!planet) return;
  const sizes = ["small", "medium", "large", "huge"] as const;
  const size = sizes[Math.floor(rng() * sizes.length)] ?? "small";
  const bonusCount = size === "small" ? 1 : size === "medium" ? 2 : 3;
  const habCount = size === "small" ? 1 : size === "medium" ? 2 : 3;
  const minTerra = size === "huge" ? 6 : 3;
  const minerals = [0, 0, 0];
  const conc = [0, 0, 0];
  const terra = [0, 0, 0];
  for (let index = 0; index < 3; index += 1) {
    let mineral = 50 + Math.floor(rng() * 250);
    if (index < bonusCount) {
      mineral += 3000 + Math.floor(rng() * 17000);
      conc[index] = (size === "huge" ? 65 : 50) + Math.floor(rng() * (size === "huge" ? 65 : 50));
    }
    minerals[index] = mineral >> 4;
    if (index < habCount) {
      const sign = rng() < 0.5 ? -1 : 1;
      terra[index] = (minTerra + Math.floor(rng() * minTerra)) * sign;
    }
  }
  shufflePairs(minerals, conc, rng);
  shuffle(terra, rng);
  planet.surface.ironium += minerals[0] ?? 0;
  planet.surface.boranium += minerals[1] ?? 0;
  planet.surface.germanium += minerals[2] ?? 0;
  planet.conc.ironium = Math.min(100, planet.conc.ironium + (conc[0] ?? 0));
  planet.conc.boranium = Math.min(100, planet.conc.boranium + (conc[1] ?? 0));
  planet.conc.germanium = Math.min(100, planet.conc.germanium + (conc[2] ?? 0));
  planet.env.grav = clamp(planet.env.grav + (terra[0] ?? 0));
  planet.env.temp = clamp(planet.env.temp + (terra[1] ?? 0));
  planet.env.rad = clamp(planet.env.rad + (terra[2] ?? 0));
  planet.baseEnv.grav = clamp(planet.baseEnv.grav + (terra[0] ?? 0));
  planet.baseEnv.temp = clamp(planet.baseEnv.temp + (terra[1] ?? 0));
  planet.baseEnv.rad = clamp(planet.baseEnv.rad + (terra[2] ?? 0));
  const owner = planet.owner === null ? undefined : playerByNum(ctx.state, planet.owner);
  if (owner && !livesOnStarbases(owner) && planet.population > 0) {
    const kill = size === "small" ? 0.25 : size === "medium" ? 0.45 : size === "large" ? 0.65 : 0.85;
    planet.population = Math.trunc(planet.population * (1 - kill));
  }
  const message = cometStrikeMessage({ planet: planet.name, size });
  emit(ctx, message.type, "all", { planetId: planet.id, size, text: message.text });
}

function collisionWorld(ctx: TurnContext, planetId: string): CollisionWorld | null {
  const planet = ctx.state.planets.find((item) => item.id === planetId);
  if (!planet) return null;
  const owner = planet.owner === null ? undefined : playerByNum(ctx.state, planet.owner);
  return {
    id: planet.id,
    owned: planet.owner !== null,
    colonizedYear: planet.settledYear,
    population: planet.population,
    isAR: owner ? livesOnStarbases(owner) : false,
    factories: planet.factories,
    mines: planet.mines,
    defenses: planet.defenses,
    surface: { ...planet.surface },
    concentration: { ...planet.conc },
  };
}

function nextHazardId(ctx: TurnContext): number {
  let max = 0;
  for (const hazard of ctx.state.hazards) {
    const match = /^hazard-(\d+)$/.exec(hazard.id);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return max + 1;
}

function nextWormholeId(ctx: TurnContext): number {
  let max = 0;
  for (const pair of ctx.state.wormholes) {
    const match = /^wormhole-(\d+)$/.exec(pair.id);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return max + 1;
}

function shufflePairs(left: number[], right: number[], rng: () => number): void {
  for (let index = left.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(rng() * (index + 1));
    const a = left[index] ?? 0;
    const b = right[index] ?? 0;
    left[index] = left[swap] ?? 0;
    right[index] = right[swap] ?? 0;
    left[swap] = a;
    right[swap] = b;
  }
}

function shuffle(values: number[], rng: () => number): void {
  for (let index = values.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(rng() * (index + 1));
    const left = values[index] ?? 0;
    values[index] = values[swap] ?? 0;
    values[swap] = left;
  }
}

function clamp(value: number): number {
  return Math.max(ATTRIBUTE_MIN, Math.min(ATTRIBUTE_MAX, value));
}
