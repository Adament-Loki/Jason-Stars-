import type { GameEvent, OrderOp, PlayerView, Size, ValidationMessage } from "@jason-stars/contracts";

export type TurnStatus = {
  year: number;
  stateVersion: number;
  status: string;
  submitted: boolean;
  seats: { num: number; name: string; kind: "human" | "ai"; submitted: boolean; status: "active" | "dead" | "resigned" }[];
};

export type GameHeader = {
  id: string;
  name: string;
  year: number;
  universe: { size: Size };
};

export class GameSession {
  constructor(readonly id: string) {}

  async open(): Promise<GameHeader | "missing" | { error: string }> {
    const detail = await fetch(`/api/games/${this.id}`);
    if (detail.status === 404) return "missing";
    if (!detail.ok) return { error: await problemMessage(detail, "Could not load that game.") };
    const body = await detail.json() as GameHeader;
    if (!body.universe?.size) return { error: "The saved game is missing its universe." };
    const opened = await fetch(`/api/games/${this.id}/open`, { method: "POST" });
    if (!opened.ok) return { error: await problemMessage(opened, "Could not open that game.") };
    return body;
  }

  async view(draft = true): Promise<PlayerView> {
    return readJson<PlayerView>(`/api/games/${this.id}/view?draft=${draft ? "1" : "0"}`);
  }

  async history(year: number): Promise<PlayerView> {
    return readJson<PlayerView>(`/api/games/${this.id}/view?year=${year}`);
  }

  async status(): Promise<TurnStatus> {
    return readJson<TurnStatus>(`/api/games/${this.id}/status`);
  }

  async messages(year?: number): Promise<GameEvent[]> {
    const query = year === undefined ? "" : `?year=${year}`;
    return readJson<GameEvent[]>(`/api/games/${this.id}/messages${query}`);
  }

  async submit(year: number): Promise<TurnStatus> {
    const response = await fetch(`/api/games/${this.id}/submit`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ year }),
    });
    if (!response.ok) throw new Error("Could not submit the turn.");
    const body = await response.json() as { status: TurnStatus };
    return body.status;
  }

  async keepPlaying(): Promise<TurnStatus> {
    const response = await fetch(`/api/games/${this.id}/keep-playing`, { method: "POST" });
    if (!response.ok) throw new Error("Could not keep playing.");
    return response.json() as Promise<TurnStatus>;
  }

  async unsubmit(): Promise<TurnStatus> {
    const response = await fetch(`/api/games/${this.id}/unsubmit`, { method: "POST" });
    if (!response.ok) throw new Error("Could not unsubmit the turn.");
    return response.json() as Promise<TurnStatus>;
  }

  async appendOps(ops: OrderOp[]): Promise<{ draftVersion: number; accepted: number[]; rejected: { index: number; messages: ValidationMessage[] }[] }> {
    const response = await fetch(`/api/games/${this.id}/orders/ops`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ops }),
    });
    const body = await response.json() as {
      draftVersion?: number;
      accepted?: number[];
      rejected?: { index: number; messages: ValidationMessage[] }[];
      message?: string;
      problems?: { message: string }[];
    };
    if (!response.ok) throw new Error(body.message ?? body.problems?.[0]?.message ?? "Could not save those orders.");
    return {
      draftVersion: body.draftVersion ?? 0,
      accepted: body.accepted ?? [],
      rejected: body.rejected ?? [],
    };
  }

  async estimateRoute(fleetId: string): Promise<{
    years: number;
    fuelMg: number;
    fuelOut: boolean;
    legs: { distanceLy: number; warp: number; years: number; fuelMg: number; fuelOut: boolean; expectedHits: number; expectedDamage: number; shortcut: { id: string; distance: number } | null }[];
  }> {
    const response = await fetch(`/api/games/${this.id}/estimates/route`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ fleetId }),
    });
    if (!response.ok) throw new Error("Could not estimate the route.");
    return response.json() as Promise<{
      years: number;
      fuelMg: number;
      fuelOut: boolean;
      legs: { distanceLy: number; warp: number; years: number; fuelMg: number; fuelOut: boolean; expectedHits: number; expectedDamage: number; shortcut: { id: string; distance: number } | null }[];
    }>;
  }

  async scores(): Promise<{ num: number; name: string; score: number; status: string }[]> {
    return readJson(`/api/games/${this.id}/scores`);
  }

  async battle(battleId: string): Promise<{ id: string; record: import("@jason-stars/contracts").BattleRecord }> {
    return readJson(`/api/games/${this.id}/battles/${encodeURIComponent(battleId)}`);
  }

  async estimateProduction(planetId: string): Promise<{ years: number; blocked: boolean; reason: string | null }> {
    const response = await fetch(`/api/games/${this.id}/estimates/production`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ planetId }),
    });
    if (!response.ok) throw new Error("Could not estimate production.");
    return response.json() as Promise<{ years: number; blocked: boolean; reason: string | null }>;
  }
}

async function readJson<T>(path: string): Promise<T> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(await problemMessage(response, `Request failed: ${path}`));
  return response.json() as Promise<T>;
}

async function problemMessage(response: Response, fallback: string): Promise<string> {
  try {
    const body = await response.json() as { message?: string; problems?: { message?: string }[] };
    const problem = body.problems?.find((item) => typeof item.message === "string" && item.message)?.message;
    if (problem) return problem;
    if (typeof body.message === "string" && body.message) return body.message;
  } catch {
    // The body was not JSON.
  }
  return fallback;
}
