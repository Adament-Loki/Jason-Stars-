import { defaultVictory, type PlayerState, type VictoryConditions } from "@jason-stars/contracts";
import { emit, type TurnContext } from "../context.js";

/** Step 33. Declare winners from the seven conditions and last team standing. */
export function checkVictory(ctx: TurnContext): void {
  if (ctx.state.status === "finished" || ctx.state.winners.length > 0) return;
  const rules = victoryOf(ctx);
  const elapsed = ctx.state.year - ctx.rules.gameConfig.startYear;
  if (elapsed < rules.minYears) return;

  const teams = teamsOf(ctx);
  const winners = new Set<number>();
  const standing = teams.filter((team) => team.members.some((player) => player.status === "active"));
  if (rules.lastPlayerStanding && standing.length === 1) {
    for (const player of standing[0]!.members) winners.add(player.num);
  }

  for (const team of teams) {
    if (metCount(ctx, team, teams, rules, elapsed) >= rules.criteriaRequired) {
      for (const player of team.members) winners.add(player.num);
    }
  }

  if (winners.size === 0) return;
  const nums = [...winners].sort((left, right) => left - right);
  ctx.state.winners = nums;
  ctx.state.status = "finished";
  for (const player of ctx.state.players) {
    if (winners.has(player.num)) player.achievedVictory = true;
  }
  emit(ctx, "victory", "all", { winners: nums });
}

function victoryOf(ctx: TurnContext): VictoryConditions {
  return ctx.state.victory ?? defaultVictory(ctx.rules.gameConfig);
}

type Team = { key: string; members: PlayerState[] };

function teamsOf(ctx: TurnContext): Team[] {
  const groups = new Map<string, PlayerState[]>();
  for (const player of [...ctx.state.players].sort((left, right) => left.num - right.num)) {
    const seat = ctx.state.seats.find((item) => item.num === player.num);
    const key = seat?.team ? `team:${seat.team}` : `seat:${player.num}`;
    const members = groups.get(key) ?? [];
    members.push(player);
    groups.set(key, members);
  }
  return [...groups.entries()].map(([key, members]) => ({ key, members }));
}

function metCount(ctx: TurnContext, team: Team, teams: Team[], rules: VictoryConditions, elapsed: number): number {
  const enabled = rules.enabled;
  let met = 0;
  if (enabled.ownPlanetsPct !== undefined && ownsPlanets(ctx, team, enabled.ownPlanetsPct)) met += 1;
  if (enabled.attainTech && team.members.some((player) => attainedTech(player, enabled.attainTech!.level, enabled.attainTech!.fields))) met += 1;
  if (enabled.exceedScore !== undefined && team.members.some((player) => player.stats.score >= enabled.exceedScore!)) met += 1;
  if (enabled.exceedSecondPlacePct !== undefined && exceedsSecond(team, teams, enabled.exceedSecondPlacePct)) met += 1;
  if (enabled.productionCapacityK !== undefined && teamResources(team) >= enabled.productionCapacityK * 1000) met += 1;
  if (enabled.capitalShips !== undefined && teamCapitals(team) >= enabled.capitalShips) met += 1;
  if (enabled.highestScoreAfterYears !== undefined && elapsed >= enabled.highestScoreAfterYears && highestScore(team, teams)) met += 1;
  return met;
}

function ownsPlanets(ctx: TurnContext, team: Team, pct: number): boolean {
  const total = ctx.state.planets.length;
  if (total === 0) return false;
  const owned = ctx.state.planets.filter((planet) => team.members.some((player) => player.num === planet.owner)).length;
  return (owned / total) * 100 >= pct;
}

function attainedTech(player: PlayerState, level: number, fields: number): boolean {
  return Object.values(player.research.level).filter((value) => value >= level).length >= fields;
}

function exceedsSecond(team: Team, teams: Team[], pct: number): boolean {
  const score = teamScore(team);
  const second = Math.max(0, ...teams.filter((other) => other.key !== team.key).map((other) => teamScore(other)));
  return score >= second * (1 + pct / 100);
}

function highestScore(team: Team, teams: Team[]): boolean {
  const best = Math.max(...teams.map((other) => teamScore(other)));
  return teamScore(team) === best;
}

function teamScore(team: Team): number {
  return team.members.reduce((sum, player) => sum + player.stats.score, 0);
}

function teamResources(team: Team): number {
  return team.members.reduce((sum, player) => sum + player.stats.resources, 0);
}

function teamCapitals(team: Team): number {
  return team.members.reduce((sum, player) => sum + (player.stats.ships.capitals ?? 0), 0);
}
