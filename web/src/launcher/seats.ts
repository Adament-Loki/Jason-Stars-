import {
  PERSONA_AXES,
  personaFor,
  withUniqueRaceNames,
  type GameSettings,
  type PersonaChoice,
  type Seat,
} from "@jason-stars/contracts";
import type { DraftSeat, NewGameDraft } from "./draft";
import { recalledRace } from "./seat-memory";

export const SEAT_COLORS = [
  "#4c8dff",
  "#e25b4c",
  "#3cb371",
  "#d4a017",
  "#9b6bdf",
  "#2bb3c0",
  "#e07a2f",
  "#d45d9a",
  "#7a8b3a",
  "#5c6b8a",
] as const;

export const PERSONA_LABELS: Record<Exclude<PersonaChoice, "custom">, string> = {
  balanced: "Balanced",
  technologist: "Researcher (Technologist)",
  expansionist: "Expander (Expansionist)",
  militarist: "Warmonger (Militarist)",
  industrialist: "Industrialist",
  random: "Random",
};

export function syncSeats(seats: DraftSeat[], count: number): DraftSeat[] {
  const next = seats.slice(0, count).map((seat, index) => ({ ...seat, color: seat.color || colorFor(index) }));
  while (next.length < count) next.push(blankSeat(next.length));
  if (!next.some((seat) => seat.kind === "human") && next[0]) next[0] = { ...next[0], kind: "human" };
  const humans = next.filter((seat) => seat.kind === "human");
  if (humans.length > 1) {
    let kept = false;
    return next.map((seat) => {
      if (seat.kind !== "human") return seat;
      if (!kept) {
        kept = true;
        return seat;
      }
      return { ...seat, kind: "ai" };
    });
  }
  return next;
}

export function moveHuman(seats: DraftSeat[], index: number): DraftSeat[] {
  return seats.map((seat, seatIndex) => ({
    ...seat,
    kind: seatIndex === index ? "human" : "ai",
  }));
}

export function moveSeat(seats: DraftSeat[], from: number, to: number): DraftSeat[] {
  if (to < 0 || to >= seats.length || from === to) return seats;
  const next = seats.slice();
  const [seat] = next.splice(from, 1);
  if (!seat) return seats;
  next.splice(to, 0, seat);
  return next;
}

export function seatsForValidation(draft: NewGameDraft): Seat[] {
  const seats = draft.seats.map((seat, index) => toSeat(seat, index + 1));
  return withUniqueRaceNames(seats);
}

export function settingsForDraft(draft: NewGameDraft): GameSettings {
  return {
    schema: "gameSettings",
    schemaVersion: 1,
    name: draft.name,
    size: draft.size,
    density: draft.density,
    playerPositions: draft.playerPositions,
    seed: draft.seed,
    maxPlayers: draft.players,
    randomEvents: draft.randomEvents,
    publicPlayerScores: draft.publicPlayerScores,
    computerAlliances: draft.computerAlliances,
    slowTech: draft.slowTech,
    startMode: draft.accelerated ? "accelerated" : "normal",
    maxMinerals: draft.maxMinerals,
    victory: draft.victory ?? {
      enabled: {},
      criteriaRequired: 1,
      minYears: 50,
      lastPlayerStanding: true,
    },
    mode: "local",
    teamsWinTogether: true,
  };
}

export function personaAxes(choice: PersonaChoice): { research: number; expansion: number; aggression: number } {
  if (choice === "random" || choice === "custom") return { ...PERSONA_AXES.balanced };
  return { ...PERSONA_AXES[choice] };
}

function toSeat(seat: DraftSeat, num: number): Seat {
  const snapshot = seat.race?.locked ? recalledRace(seat.id) ?? seat.race.snapshot : seat.race?.snapshot;
  return {
    num,
    kind: seat.kind,
    ai: seat.kind === "ai" ? { persona: personaFor(seat.persona === "custom" ? "balanced" : seat.persona) } : null,
    raceSnapshot: snapshot ?? {},
    raceMeta: seat.race?.meta ?? { name: "", plural: "", portrait: 0, sigil: 0, handicapPoints: 0, prt: "" },
    raceSource: seat.race?.source ?? { kind: "new" },
    team: seat.team,
    alliance: seat.alliance,
    color: seat.color,
  };
}

function blankSeat(index: number): DraftSeat {
  return {
    id: `seat-${index + 1}-${colorFor(index)}`,
    kind: index === 0 ? "human" : "ai",
    persona: "balanced",
    race: null,
    team: null,
    alliance: null,
    color: colorFor(index),
  };
}

function colorFor(index: number): string {
  return SEAT_COLORS[index % SEAT_COLORS.length] ?? SEAT_COLORS[0];
}