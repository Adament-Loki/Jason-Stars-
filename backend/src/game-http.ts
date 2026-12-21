import type { IncomingMessage, ServerResponse } from "node:http";
import type { GameEvent, GameState, PlayerView, StoredBattle } from "@jason-stars/contracts";
import { estimateProduction, estimateRoute, type RulesBundle } from "@jason-stars/engine/game";
import type { GameStore } from "./db/store.js";
import {
  designHulls,
  designList,
  designParts,
  designPreview,
  designSession,
  designUpgrade,
  focusResearch,
  mutateDesign,
  researchDocument,
  researchPart,
  researchTree,
  saveResearch,
} from "./game-catalog.js";
import { sendJson } from "./http.js";
import {
  TurnError,
  appendOps,
  draftState,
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

const TURN_PATH = /^\/api\/games\/([^/]+)\/(view|orders|orders\/ops|orders\/validate|submit|unsubmit|status|messages|scores|keep-playing|estimates\/route|estimates\/production|battles\/([^/]+)|research(?:\/.*)?|designs(?:\/.*)?)$/;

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
      sendJson(response, 200, routeEstimate(draftState(store, id, state, seat, rules), seat, body, rules));
      return true;
    }

    if (action === "estimates/production" && request.method === "POST") {
      const body = await readJson(request, response);
      if (body === undefined) return true;
      sendJson(response, 200, productionEstimate(draftState(store, id, state, seat, rules), seat, body, rules));
      return true;
    }

    if (action === "research" || action.startsWith("research/")) {
      await handleGameResearch(request, response, action, url, store, id, state, seat, rules);
      return true;
    }

    if (action === "designs" || action.startsWith("designs/")) {
      await handleGameDesigns(request, response, action, url, store, id, state, seat, rules);
      return true;
    }

    sendJson(response, 405, { problems: [{ path: "method", message: "Method not allowed." }] });
    return true;
  } catch (error) {
    if (error instanceof TurnError) {
      sendJson(response, error.status, {
        message: error.message,
        problems: [{ path: error.path, message: error.message }],
      });
      return true;
    }
    throw error;
  }
}

async function handleGameResearch(
  request: IncomingMessage,
  response: ServerResponse,
  action: string,
  url: URL,
  store: GameStore,
  gameId: string,
  state: GameState,
  seat: number,
  rules: RulesBundle,
): Promise<void> {
  if (action === "research" && request.method === "GET") {
    sendJson(response, 200, researchDocument(store, gameId, state, seat, rules));
    return;
  }
  if (action === "research" && request.method === "PUT") {
    const body = await readJson(request, response);
    if (body === undefined) return;
    sendJson(response, 200, saveResearch(store, gameId, state, seat, rules, body));
    return;
  }
  if (action === "research/tree" && request.method === "GET") {
    sendJson(response, 200, researchTree(store, gameId, state, seat, rules, url.searchParams));
    return;
  }
  if (action.startsWith("research/parts/") && request.method === "GET") {
    const partId = decodeURIComponent(action.slice("research/parts/".length));
    sendJson(response, 200, researchPart(store, gameId, state, seat, rules, partId));
    return;
  }
  if (action === "research/focus" && request.method === "POST") {
    const body = await readJson(request, response);
    if (body === undefined) return;
    sendJson(response, 200, focusResearch(store, gameId, state, seat, rules, body));
    return;
  }
  sendJson(response, 405, { message: "Method not allowed.", problems: [{ path: "method", message: "Method not allowed." }] });
}

async function handleGameDesigns(
  request: IncomingMessage,
  response: ServerResponse,
  action: string,
  url: URL,
  store: GameStore,
  gameId: string,
  state: GameState,
  seat: number,
  rules: RulesBundle,
): Promise<void> {
  const route = action.slice("designs".length) || "/";
  if (route === "/session" && request.method === "GET") {
    sendJson(response, 200, designSession(store, gameId, state, seat, rules));
    return;
  }
  if (route === "/hulls" && request.method === "GET") {
    sendJson(response, 200, { hulls: designHulls(store, gameId, state, seat, rules) });
    return;
  }
  if (route === "/parts" && request.method === "GET") {
    const hullId = url.searchParams.get("hullId") ?? "";
    const slotText = url.searchParams.get("slotIndex");
    const slotIndex = slotText === null || slotText === "" ? null : Number(slotText);
    sendJson(response, 200, {
      parts: designParts(store, gameId, state, seat, rules, hullId, slotIndex !== null && Number.isInteger(slotIndex) ? slotIndex : null, url.searchParams.get("showLocked") === "1"),
    });
    return;
  }
  if (route === "/" && request.method === "GET") {
    const kind = url.searchParams.get("kind");
    sendJson(response, 200, { designs: designList(store, gameId, state, seat, rules, kind === "ship" || kind === "starbase" ? kind : undefined) });
    return;
  }
  if (route === "/preview" && request.method === "POST") {
    const body = await readJson(request, response);
    if (body === undefined) return;
    sendJson(response, 200, designPreview(store, gameId, state, seat, rules, body));
    return;
  }
  if (route === "/upgrade" && request.method === "POST") {
    const body = await readJson(request, response);
    if (body === undefined) return;
    sendJson(response, 200, { cost: designUpgrade(store, gameId, state, seat, rules, body) });
    return;
  }
  if (route === "/" && request.method === "POST") {
    const body = await readJson(request, response);
    if (body === undefined) return;
    sendJson(response, 201, mutateDesign(store, gameId, state, seat, rules, "create", undefined, body, false));
    return;
  }
  const copy = route.match(/^\/([^/]+)\/copy$/);
  if (copy && request.method === "POST") {
    const body = await readJson(request, response);
    if (body === undefined) return;
    sendJson(response, 201, mutateDesign(store, gameId, state, seat, rules, "copy", decodeURIComponent(copy[1] ?? ""), body, false));
    return;
  }
  const one = route.match(/^\/([^/]+)$/);
  if (one && request.method === "PUT") {
    const body = await readJson(request, response);
    if (body === undefined) return;
    sendJson(response, 200, mutateDesign(store, gameId, state, seat, rules, "update", decodeURIComponent(one[1] ?? ""), body, false));
    return;
  }
  if (one && request.method === "DELETE") {
    mutateDesign(store, gameId, state, seat, rules, "delete", decodeURIComponent(one[1] ?? ""), {}, url.searchParams.get("confirm") === "destroy");
    sendJson(response, 200, { ok: true });
    return;
  }
  sendJson(response, 404, { message: "Not found.", problems: [{ path: "designs", message: "Not found." }] });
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
