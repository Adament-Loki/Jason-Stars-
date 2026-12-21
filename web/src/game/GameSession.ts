import type { GameEvent, PlayerView, Size } from "@jason-stars/contracts";

export type TurnStatus = {
  year: number;
  stateVersion: number;
  status: string;
  submitted: boolean;
  seats: { num: number; name: string; kind: "human" | "ai"; submitted: boolean; status: "active" | "dead" }[];
};

export type GameHeader = {
  id: string;
  name: string;
  year: number;
  universe: { size: Size };
};

export class GameSession {
  constructor(readonly id: string) {}

  async open(): Promise<GameHeader | "missing" | "error"> {
    const detail = await fetch(`/api/games/${this.id}`);
    if (detail.status === 404) return "missing";
    if (!detail.ok) return "error";
    const body = await detail.json() as GameHeader;
    if (!body.universe?.size) return "error";
    const opened = await fetch(`/api/games/${this.id}/open`, { method: "POST" });
    if (!opened.ok) return "error";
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

  async unsubmit(): Promise<TurnStatus> {
    const response = await fetch(`/api/games/${this.id}/unsubmit`, { method: "POST" });
    if (!response.ok) throw new Error("Could not unsubmit the turn.");
    return response.json() as Promise<TurnStatus>;
  }
}

async function readJson<T>(path: string): Promise<T> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Request failed: ${path}`);
  return response.json() as Promise<T>;
}
