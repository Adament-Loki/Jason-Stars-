import type { IncomingMessage, ServerResponse } from "node:http";
import {
  buildInitialDiplomacy,
  validateGameSettings,
  validateSeats,
  type GameConfig,
  type GameSettings,
  type GameSummary,
  type InitialDiplomacy,
  type Seat,
} from "@jason-stars/contracts";
import { createUniverse } from "@jason-stars/engine";
import { resolveSeatPersona } from "@jason-stars/ai";
import { createGame, type RulesBundle } from "@jason-stars/engine/game";
import { raceFromJson, racePublicSummary, raceToJson, validate, type Race } from "@jason-stars/engine/race";
import type { Universe } from "@jason-stars/contracts";
import type { GameStore, StoredGame, StoredRace } from "./db/store.js";
import { sendJson } from "./http.js";
import { exportPlay, restorePlay, validatePlay } from "./game-play.js";
import { ensureGameState, persistOpening, rulesForGame } from "./turn-service.js";

const MAX_GAME_BODY = 32 * 1024 * 1024;
export async function handleGames(
  request: IncomingMessage,
  response: ServerResponse,
  path: string,
  store: GameStore,
  config: GameConfig,
  rules: RulesBundle,
): Promise<boolean> {
  if (!path.startsWith("/api/games") && !path.startsWith("/api/races") && path !== "/api/game-config") return false;
  const url = new URL(request.url ?? "/", "http://127.0.0.1");

  if (path === "/api/game-config" && request.method === "GET") {
    sendJson(response, 200, config);
    return true;
  }

  if (path === "/api/games" && request.method === "GET") {
    sendJson(response, 200, store.listGames().map(summaryOf));
    return true;
  }
  if (path === "/api/games/last" && request.method === "GET") {
    const game = store.lastOpened();
    if (!game) {
      response.writeHead(204);
      response.end();
      return true;
    }
    sendJson(response, 200, summaryOf(game));
    return true;
  }
  if (path === "/api/games" && request.method === "POST") {
    const body = await readJson(request, response);
    if (body === undefined) return true;
    const created = createFromBody(body, store, config, rules);
    if (!created.ok) {
      sendJson(response, 400, { problems: created.problems });
      return true;
    }
    sendJson(response, 201, { id: created.id });
    return true;
  }
  if (path === "/api/games/import" && request.method === "POST") {
    const body = await readJson(request, response);
    if (body === undefined) return true;
    const created = importGame(body, store, config, rules);
    if (!created.ok) {
      sendJson(response, 400, { problems: created.problems });
      return true;
    }
    sendJson(response, 201, { id: created.id });
    return true;
  }

  const gameMatch = /^\/api\/games\/([^/]+)(?:\/(open|export))?$/.exec(path);
  if (gameMatch) {
    const id = decodeURIComponent(gameMatch[1] ?? "");
    const action = gameMatch[2];
    if (!action && request.method === "GET") {
      const game = store.getGame(id);
      if (!game) {
        sendJson(response, 404, { problems: [{ path: "id", message: "Game not found." }] });
        return true;
      }
      sendJson(response, 200, gameDocument(game, url.searchParams.get("full") === "1"));
      return true;
    }
    if (!action && request.method === "DELETE") {
      if (url.searchParams.get("confirm") !== "1") {
        sendJson(response, 400, { problems: [{ path: "confirm", message: "Delete needs confirm=1." }] });
        return true;
      }
      if (!store.deleteGame(id)) {
        sendJson(response, 404, { problems: [{ path: "id", message: "Game not found." }] });
        return true;
      }
      sendJson(response, 200, { id });
      return true;
    }
    if (action === "open" && request.method === "POST") {
      const game = store.touchGame(id);
      if (!game) {
        sendJson(response, 404, { problems: [{ path: "id", message: "Game not found." }] });
        return true;
      }
      try {
        ensureGameState(store, game, rulesForGame(store, game, rules));
      } catch (error) {
        const message = error instanceof Error ? error.message : "Could not open the game.";
        sendJson(response, 500, { problems: [{ path: "game", message }] });
        return true;
      }
      sendJson(response, 200, summaryOf(store.getGame(id) ?? game));
      return true;
    }
    if (action === "export" && request.method === "GET") {
      const game = store.getGame(id);
      if (!game) {
        sendJson(response, 404, { problems: [{ path: "id", message: "Game not found." }] });
        return true;
      }
      sendJson(response, 200, exportDocument(game, store));
      return true;
    }
  }

  if (path === "/api/races" && request.method === "GET") {
    sendJson(response, 200, store.listRaces().map(raceSummary));
    return true;
  }
  const raceMatch = /^\/api\/races\/([^/]+)$/.exec(path);
  if (path === "/api/races" && request.method === "PUT") {
    const body = await readJson(request, response);
    if (body === undefined) return true;
    const saved = putRace(body, store);
    if (!saved.ok) {
      sendJson(response, 400, { problems: saved.problems });
      return true;
    }
    sendJson(response, 200, raceSummary(saved.race));
    return true;
  }
  if (raceMatch && request.method === "GET") {
    const race = store.getRace(decodeURIComponent(raceMatch[1] ?? ""));
    if (!race) {
      sendJson(response, 404, { problems: [{ path: "id", message: "Race not found." }] });
      return true;
    }
    sendJson(response, 200, { ...raceSummary(race), envelope: JSON.parse(race.envelopeJson) as unknown });
    return true;
  }
  if (raceMatch && request.method === "PUT") {
    const body = await readJson(request, response);
    if (body === undefined) return true;
    const saved = putRace(body, store, decodeURIComponent(raceMatch[1] ?? ""));
    if (!saved.ok) {
      sendJson(response, 400, { problems: saved.problems });
      return true;
    }
    sendJson(response, 200, raceSummary(saved.race));
    return true;
  }
  if (raceMatch && request.method === "DELETE") {
    if (!store.deleteRace(decodeURIComponent(raceMatch[1] ?? ""))) {
      sendJson(response, 404, { problems: [{ path: "id", message: "Race not found." }] });
      return true;
    }
    sendJson(response, 200, { id: raceMatch[1] });
    return true;
  }

  sendJson(response, 405, { problems: [{ path: "method", message: "Method not allowed." }] });
  return true;
}

function createFromBody(
  body: unknown,
  store: GameStore,
  config: GameConfig,
  rules: RulesBundle,
): { ok: true; id: string } | { ok: false; problems: { path: string; message: string }[] } {
  if (!isRecord(body)) return { ok: false, problems: [{ path: "body", message: "Body must be an object." }] };
  return persistGame(body.settings, body.seats, body.diplomacy, store, config, rules);
}

function importGame(
  body: unknown,
  store: GameStore,
  config: GameConfig,
  rules: RulesBundle,
): { ok: true; id: string } | { ok: false; problems: { path: string; message: string }[] } {
  if (!isRecord(body) || body.schema !== "jason-stars.game" || body.version !== 1) {
    return { ok: false, problems: [{ path: "schema", message: "Import needs a jason-stars.game version 1 document." }] };
  }
  const created = persistGame(body.settings, body.seats, body.initialDiplomacy, store, config, rules, body.universe);
  if (!created.ok || body.play === undefined) return created;
  const checked = validatePlay(body.play);
  if (!checked.ok) {
    store.deleteGame(created.id);
    return { ok: false, problems: [{ path: "play", message: checked.message }] };
  }
  try {
    restorePlay(store, created.id, checked.play);
  } catch (error) {
    store.deleteGame(created.id);
    return { ok: false, problems: [{ path: "play", message: error instanceof Error ? error.message : "Could not restore the played game." }] };
  }
  return created;
}

function persistGame(
  settingsInput: unknown,
  seatsInput: unknown,
  diplomacyInput: unknown,
  store: GameStore,
  config: GameConfig,
  rules: RulesBundle,
  universeInput?: unknown,
): { ok: true; id: string } | { ok: false; problems: { path: string; message: string }[] } {
  const problems = validateGameSettings(settingsInput, config);
  if (problems.length > 0) return { ok: false, problems };
  const settings = settingsInput as GameSettings;
  const seatProblems = validateSeats(settings, seatsInput);
  if (seatProblems.length > 0) return { ok: false, problems: seatProblems };
  const checked = checkSeats(seatsInput as Seat[]);
  if (!checked.ok) return checked;
  const seats = checked.seats.map((seat) => seat.kind === "ai" && seat.ai
    ? { ...seat, ai: { persona: resolveSeatPersona(seat.ai.persona, settings.seed, seat.num) } }
    : seat);
  const diplomacy = buildInitialDiplomacy(settings, seats);
  if (diplomacyInput !== undefined && JSON.stringify(diplomacyInput) !== JSON.stringify(diplomacy)) {
    return { ok: false, problems: [{ path: "diplomacy", message: "Initial diplomacy must match the server result." }] };
  }
  const universe = universeInput === undefined
    ? createUniverse({
      size: settings.size,
      seed: settings.seed,
      players: seats.length,
      events: settings.randomEvents,
      density: settings.density,
      playerPositions: settings.playerPositions,
    }).toDocument()
    : universeInput;
  if (universeInput !== undefined) {
    const expected = createUniverse({
      size: settings.size,
      seed: settings.seed,
      players: seats.length,
      events: settings.randomEvents,
      density: settings.density,
      playerPositions: settings.playerPositions,
    }).toDocument();
    if (JSON.stringify(universeInput) !== JSON.stringify(expected)) {
      return { ok: false, problems: [{ path: "universe", message: "Imported universe does not match the settings." }] };
    }
  }
  let opening;
  try {
    opening = createGame({
      settings,
      seats,
      initialDiplomacy: diplomacy,
      universe: universe as Universe,
      rules,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not create the game.";
    return { ok: false, problems: [{ path: "game", message }] };
  }
  store.putRulesBundle(rules.hash, rules.body);
  const stored = store.createGame({
    name: settings.name,
    status: "active",
    year: config.startYear,
    settingsJson: JSON.stringify(settings),
    universeJson: JSON.stringify(universe),
    diplomacyJson: JSON.stringify(diplomacy),
    rulesVersion: rules.hash,
    seats: seats.map((seat) => ({
      num: seat.num,
      kind: seat.kind,
      aiJson: seat.ai === null ? null : JSON.stringify(seat.ai),
      raceSnapshotJson: JSON.stringify(seat.raceSnapshot),
      raceMetaJson: JSON.stringify(seat.raceMeta),
      raceSourceJson: JSON.stringify(seat.raceSource),
      team: seat.team,
      alliance: seat.alliance,
      color: seat.color,
    })),
  });
  persistOpening(store, stored.id, opening, rules);
  return { ok: true, id: stored.id };
}

function checkSeats(seats: Seat[]): { ok: true; seats: Seat[] } | { ok: false; problems: { path: string; message: string }[] } {
  const problems: { path: string; message: string }[] = [];
  const next = seats.map((seat, index) => {
    try {
      const race = raceFromJson(seat.raceSnapshot);
      const errors = validate(race);
      if (errors.length > 0) {
        problems.push({ path: `seats.${index}.raceSnapshot`, message: errors.join("; ") });
        return seat;
      }
      const summary = racePublicSummary(race);
      return {
        ...seat,
        raceSnapshot: raceToJson(race) as unknown as Seat["raceSnapshot"],
        raceMeta: {
          name: summary.name,
          plural: summary.plural,
          portrait: summary.portrait,
          sigil: summary.sigil,
          handicapPoints: summary.handicapPoints,
          prt: summary.prt,
        },
      };
    } catch (error) {
      problems.push({
        path: `seats.${index}.raceSnapshot`,
        message: error instanceof Error ? error.message : "Race snapshot is invalid.",
      });
      return seat;
    }
  });
  if (problems.length > 0) return { ok: false, problems };
  return { ok: true, seats: next };
}

function putRace(
  body: unknown,
  store: GameStore,
  id?: string,
): { ok: true; race: StoredRace } | { ok: false; problems: { path: string; message: string }[] } {
  const classified = classifyRaceFile(body);
  if (classified === "damaged" || classified === "plain" || !isRecord(body) || !isRecord(body.meta)) {
    return { ok: false, problems: [{ path: "envelope", message: "Race library stores a race-file envelope." }] };
  }
  const meta = body.meta;
  if (typeof meta.name !== "string" || typeof meta.plural !== "string" || typeof meta.portrait !== "number" || typeof meta.sigil !== "number") {
    return { ok: false, problems: [{ path: "meta", message: "Race header is incomplete." }] };
  }
  let handicapPoints = typeof meta.handicapPoints === "number" ? meta.handicapPoints : 0;
  let prt = typeof meta.prt === "string" ? meta.prt : "";
  if (classified === "unlocked") {
    try {
      const race = raceFromJson(body.race);
      const errors = validate(race);
      if (errors.length > 0) return { ok: false, problems: [{ path: "race", message: errors.join("; ") }] };
      const summary = racePublicSummary(race);
      handicapPoints = summary.handicapPoints;
      prt = summary.prt;
    } catch (error) {
      return { ok: false, problems: [{ path: "race", message: error instanceof Error ? error.message : "Race is invalid." }] };
    }
  }
  const race = store.putRace({
    ...(id ? { id } : {}),
    name: meta.name,
    plural: meta.plural,
    prt,
    portrait: meta.portrait,
    sigil: meta.sigil,
    handicapPoints,
    locked: classified === "locked",
    envelopeJson: JSON.stringify(body),
  });
  return { ok: true, race };
}

function classifyRaceFile(value: unknown): "locked" | "unlocked" | "plain" | "damaged" {
  if (!isRecord(value)) return "plain";
  const envelope = value.schema === "raceFile" || ("meta" in value && ("payload" in value || "race" in value));
  if (!envelope) return "plain";
  if (isRecord(value.meta) && value.meta.locked === true && typeof value.payload === "string") return "locked";
  if (isRecord(value.meta) && value.meta.locked === false && isRecord(value.race)) return "unlocked";
  return "damaged";
}

function summaryOf(game: StoredGame): GameSummary {
  const settings = JSON.parse(game.settingsJson) as GameSettings;
  return {
    id: game.id,
    name: game.name,
    status: game.status === "setup" || game.status === "finished" ? game.status : "active",
    year: game.year,
    size: settings.size,
    humans: game.seats.filter((seat) => seat.kind === "human").length,
    ais: game.seats.filter((seat) => seat.kind === "ai").length,
    createdAt: game.createdAt,
    lastOpenedAt: game.lastOpenedAt,
  };
}

function gameDocument(game: StoredGame, full: boolean) {
  return {
    ...summaryOf(game),
    settings: JSON.parse(game.settingsJson) as unknown,
    seats: game.seats.map((seat) => seatDocument(seat, full)),
    initialDiplomacy: JSON.parse(game.diplomacyJson) as InitialDiplomacy,
    universe: JSON.parse(game.universeJson) as unknown,
  };
}

function exportDocument(game: StoredGame, store: GameStore) {
  const play = exportPlay(store, game.id);
  return {
    schema: "jason-stars.game",
    version: 1,
    settings: JSON.parse(game.settingsJson) as unknown,
    seats: game.seats.map((seat) => seatDocument(seat, true)),
    initialDiplomacy: JSON.parse(game.diplomacyJson) as unknown,
    universe: JSON.parse(game.universeJson) as unknown,
    ...(play ? { play } : {}),
  };
}

function seatDocument(seat: StoredGame["seats"][number], full: boolean) {
  return {
    num: seat.num,
    kind: seat.kind,
    ai: seat.aiJson ? JSON.parse(seat.aiJson) as unknown : null,
    raceMeta: JSON.parse(seat.raceMetaJson) as unknown,
    raceSource: JSON.parse(seat.raceSourceJson) as unknown,
    team: seat.team,
    alliance: seat.alliance,
    color: seat.color,
    ...(full ? { raceSnapshot: JSON.parse(seat.raceSnapshotJson) as unknown } : {}),
  };
}

function raceSummary(race: StoredRace) {
  return {
    id: race.id,
    name: race.name,
    plural: race.plural,
    prt: race.prt,
    portrait: race.portrait,
    sigil: race.sigil,
    handicapPoints: race.handicapPoints,
    locked: race.locked,
    createdAt: race.createdAt,
    updatedAt: race.updatedAt,
  };
}

async function readJson(request: IncomingMessage, response: ServerResponse): Promise<unknown | undefined> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > MAX_GAME_BODY) {
      sendJson(response, 400, { problems: [{ path: "body", message: "Body is too large." }] });
      return undefined;
    }
    chunks.push(buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    sendJson(response, 400, { problems: [{ path: "body", message: "Body must be JSON." }] });
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export type { Race };
