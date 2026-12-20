import {
  ALLIANCE_LABELS,
  RANDOM_EVENT_KINDS,
  TEAM_LABELS,
  type RandomEventSettings,
  type Seat,
  type VictoryConditions,
} from "@jason-stars/contracts";

export function eventsSummary(settings: RandomEventSettings): string {
  const rates = RANDOM_EVENT_KINDS.map((kind) => settings.rates[kind]);
  const on = rates.filter((rate) => rate !== "off").length;
  const high = rates.filter((rate) => rate === "high").length;
  return `${on} of ${RANDOM_EVENT_KINDS.length} events on, ${high} high`;
}

export function victorySummary(victory: VictoryConditions): string[] {
  const lines: string[] = [];
  const enabled = victory.enabled;
  if (enabled.ownPlanetsPct !== undefined) lines.push(`Owns ${enabled.ownPlanetsPct}% of planets`);
  if (enabled.attainTech) lines.push(`Tech level ${enabled.attainTech.level} in ${enabled.attainTech.fields} fields`);
  if (enabled.exceedScore !== undefined) lines.push(`Score above ${enabled.exceedScore}`);
  if (enabled.exceedSecondPlacePct !== undefined) lines.push(`Exceeds second place by ${enabled.exceedSecondPlacePct}%`);
  if (enabled.productionCapacityK !== undefined) lines.push(`Production capacity ${enabled.productionCapacityK} thousand`);
  if (enabled.capitalShips !== undefined) lines.push(`${enabled.capitalShips} capital ships`);
  if (enabled.highestScoreAfterYears !== undefined) lines.push(`Highest score after ${enabled.highestScoreAfterYears} years`);
  lines.push(`${victory.criteriaRequired} criteria required`);
  lines.push(`Minimum ${victory.minYears} years before a winner`);
  lines.push("Last team standing is always on");
  return lines;
}

export function teamLines(seats: readonly Seat[]): string[] {
  return TEAM_LABELS.flatMap((team) => {
    const members = seats.filter((seat) => seat.team === team).map((seat) => seat.num);
    return members.length === 0 ? [] : [`Team ${team}: seats ${members.join(", ")}`];
  });
}

export function allianceLines(seats: readonly Seat[], computerAlliances: boolean): string[] {
  const lines = ALLIANCE_LABELS.flatMap((alliance) => {
    const members = seats.filter((seat) => seat.alliance === alliance).map((seat) => seat.num);
    return members.length === 0 ? [] : [`Alliance ${alliance}: seats ${members.join(", ")}`];
  });
  if (computerAlliances) lines.push("Computer players form alliances");
  return lines;
}
