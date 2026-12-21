import type { IncomingMessage, ServerResponse } from "node:http";
import type { GameEvent, GameState, PlayerView, StoredBattle } from "@jason-stars/contracts";
import { estimateProduction, estimateRoute, type RulesBundle } from "@jason-stars/engine/game";
import type { GameStore } from "./db/store.js";
import { sendJson } from "./http.js";
import {
  TurnError,
  appendOps,
  ensureGameState,
  eventsForView,
  humanSeat,
  keepPlaying,
  liveView,
  readState,
  replaceOrders,
  rulesForGame,
  statusOf,
  submitTurn,
  unsubmitTurn,
  validateDraft,
} from "./turn-service.js";

const MAX_GAME_BODY = 2 * 1024 * 1024;

const TURN_PATH = /^\/api\/games\/([^/]+)\/(view|orders|orders\/ops|orders\/validate|submit|unsubmit|status|messages|scores|keep-playing|estimates\/route|estimates\/production|battles\/([^/]+))$/;

export async function handleGameTurns(
  request: IncomingMessage,
  response: ServerResponse,
  path: string,
  store: GameStore,
  currentRules: RulesBundle,
): Promise<boolean> {
  const match = TURN_PATH.exec(path);
  if (!match) return false;
  const id = decodeURIComponent(match[1] ?? "");
  const action = match[2] ?? "";
  const battleId = match[3] ? decodeURIComponent(match[3]) : undefined;
  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  const game = store.getGame(id);
  if (!game) {
    sendJson(response, 404, { problems: [{ path: "id", message: "Game not found." }] });
    return true;
  }

  try {
    const rules = rulesForGame(store, game, currentRules);
    const state = ensureGameState(store, game, rules);
    const seat = humanSeat(game);

    if (action === "view" && request.method === "GET") {
      const yearText = url.searchParams.get("year");
      if (yearText) {
        const year = Number(yearText);
        const stored = store.getView(id, year, seat);
        if (!stored) {
          sendJson(response, 404, { problems: [{ path: "year", message: "No view for that year." }] });
          return true;
        }
        sendJson(response, 200, JSON.parse(stored.viewJson) as PlayerView);
        return true;
      }
      const draft = url.searchParams.get("draft") === "1" || url.searchParams.get("draft") === "true";
      sendJson(response, 200, liveView(store, id, state, seat, rules, draft));
      return true;
    }

    if (action === "status" && request.method === "GET") {
      sendJson(response, 200, statusOf(store, game, state));
      return true;
    }

    if (action === "messages" && request.method === "GET") {
      const year = url.searchParams.get("year") ? Number(url.searchParams.get("year")) : state.year;
      const events = year === state.year
        ? eventsForView(store, id, state.year)
        : store.listEvents(id, year).map((row) => JSON.parse(row.eventJson) as GameEvent);
      sendJson(response, 200, events.filter((event) => event.audience === "all" || event.audience.includes(seat)));
      return true;
    }

    if (action === "scores" && request.method === "GET") {
      const view = liveView(store, id, state, seat, rules, false);
      sendJson(response, 200, view.players.map((player) => ({ num: player.num, name: player.name, score: player.score, status: player.status })));
      return true;
    }

    if (action.startsWith("battles/") && request.method === "GET" && battleId) {
      const stored = store.getBattle(id, battleId);
      if (!stored) {
        sendJson(response, 404, { problems: [{ path: "battleId", message: "Battle not found." }] });
        return true;
      }
      const battle = JSON.parse(stored.battleJson) as StoredBattle;
      if (!battle.audiences.includes(seat)) {
        sendJson(response, 404, { problems: [{ path: "battleId", message: "Battle not found." }] });
        return true;
      }
      sendJson(response, 200, battle);
      return true;
    }

    if (action === "orders" && request.method === "PUT") {
      const body = await readJson(request, response);
      if (body === undefined) return true;
      sendJson(response, 200, replaceOrders(store, id, state, seat, body, rules));
      return true;
    }

    if (action === "orders/ops" && request.method === "POST") {
      const body = await readJson(request, response);
      if (body === undefined) return true;
      sendJson(response, 200, appendOps(store, id, state, seat, body, rules));
      return true;
    }

    if (action === "orders/validate" && request.method === "POST") {
      const body = await readJson(request, response);
      if (body === undefined) return true;
      sendJson(response, 200, validateDraft(store, id, state, seat, body, rules));
      return true;
    }

    if (action === "submit" && request.method === "POST") {
      const body = await readOptionalJson(request, response);
      if (body === undefined) return true;
      const year = isRecord(body) && typeof body.year === "number" ? body.year : undefined;
      sendJson(response, 200, submitTurn(store, game, rules, year));
      return true;
    }

    if (action === "unsubmit" && request.method === "POST") {
      sendJson(response, 200, unsubmitTurn(store, game, rules));
      return true;
    }

    if (action === "keep-playing" && request.method === "POST") {
      sendJson(response, 200, keepPlaying(store, game, rules));
      return true;
    }

    if (action === "estimates/route" && request.method === "POST") {
      const body = await readJson(request, response);
      if (body === undefined) return true;
      sendJson(response, 200, routeEstimate(state, seat, body, rules));
      return true;
    }

    if (action === "estimates/production" && request.method === "POST") {
      const body = await readJson(request, response);
      if (body === undefined) return true;
      sendJson(response, 200, productionEstimate(state, seat, body, rules));
      return true;
    }

    sendJson(response, 405, { problems: [{ path: "method", message: "Method not allowed." }] });
    return true;
  } catch (error) {
    if (error instanceof TurnError) {
      sendJson(response, error.status, { problems: [{ path: error.path, message: error.message }] });
      return true;
    }
    throw error;
  }
}

function routeEstimate(state: GameState, seat: number, body: unknown, rules: RulesBundle) {
  if (!isRecord(body) || typeof body.fleetId !== "string") {
    throw new TurnError(400, "fleetId", "Route estimate needs a fleet id.");
  }
  const fleet = state.fleets.find((item) => item.id === body.fleetId && item.owner === seat);
  if (!fleet) throw new TurnError(404, "fleetId", "Fleet not found.");
  return estimateRoute(state, fleet, rules);
}

function productionEstimate(state: GameState, seat: number, body: unknown, rules: RulesBundle) {
  if (!isRecord(body) || typeof body.planetId !== "string") {
    throw new TurnError(400, "planetId", "Production estimate needs a planet id.");
  }
  const planet = state.planets.find((item) => item.id === body.planetId && item.owner === seat);
  if (!planet) throw new TurnError(404, "planetId", "Planet not found.");
  return estimateProduction(state, planet, rules);
}

async function readJson(request: IncomingMessage, response: ServerResponse): Promise<unknown | undefined> {
  const raw = await readBody(request, response);
  if (raw === undefined) return undefined;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    sendJson(response, 400, { problems: [{ path: "body", message: "Body must be JSON." }] });
    return undefined;
  }
}

async function readOptionalJson(request: IncomingMessage, response: ServerResponse): Promise<unknown | undefined> {
  const raw = await readBody(request, response);
  if (raw === undefined) return undefined;
  if (raw.trim() === "") return {};
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    sendJson(response, 400, { problems: [{ path: "body", message: "Body must be JSON." }] });
    return undefined;
  }
}

async function readBody(request: IncomingMessage, response: ServerResponse): Promise<string | undefined> {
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
  return Buffer.concat(chunks).toString("utf8");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export { readState };
