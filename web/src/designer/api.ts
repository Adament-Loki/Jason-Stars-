import type { DesignMessage, DesignSpec, DesignSummary, DesignerSession, EngineAdvice, HullPack, Requirements, ShipDesign, StatRow, TechLevels } from "@jason-stars/contracts";
import { ApiError } from "../api";

export type HullCard = {
  id: string;
  name: string;
  category: string;
  kind: "ship" | "starbase";
  sizeClass: string | null;
  sizeRank: number | null;
  cost: { resources: number; ironium: number; boranium: number; germanium: number };
  mass: number;
  slots: { type: string; count: number; required: boolean }[];
  layout: {
    unit: "cell";
    slotPositions: { x: number; y: number }[];
    cargo: { x: number; y: number; w: number; h: number; round: boolean } | null;
    spaceDock: { x: number; y: number; w: number; h: number; round: boolean } | null;
    source: string;
  } | null;
  imageCount: number;
  image: string | null;
  description: string;
  sortNumber: number;
  headline: string;
  statRows: StatRow[];
  techLevel: TechLevels;
  missing: Record<string, number>;
  requires: Requirements;
  pack: string | null;
  available: boolean;
  reason: string | null;
  slotSummary: string;
};

export type PartCard = {
  id: string;
  name: string;
  category: string;
  slotType: string | null;
  cost: { resources: number; ironium: number; boranium: number; germanium: number };
  discounted: { resources: number; ironium: number; boranium: number; germanium: number };
  mass: number;
  image: string | null;
  description: string;
  sortNumber: number;
  headline: string;
  keyStat?: number | null;
  statRows: StatRow[];
  techLevel: TechLevels;
  missing: Record<string, number>;
  requires: Requirements;
  tags: string[];
  available: boolean;
  reason: string | null;
};

export type PreviewResult = { spec: DesignSpec; messages: DesignMessage[]; engineAdvice: EngineAdvice | null };

export async function fetchSession(base: string): Promise<DesignerSession> {
  return getJson(`${base}/session`) as Promise<DesignerSession>;
}

export async function fetchDesigns(kind: "ship" | "starbase", base = "/api/designs"): Promise<DesignSummary[]> {
  const body = await getJson(`${base}?kind=${kind}`);
  return body.designs as DesignSummary[];
}

export async function fetchHulls(base = "/api/designs"): Promise<HullCard[]> {
  const body = await getJson(`${base}/hulls`, { cache: "no-store" });
  return body.hulls as HullCard[];
}

export async function fetchParts(hullId: string, slotIndex: number | null, showLocked: boolean, base = "/api/designs"): Promise<PartCard[]> {
  const query = new URLSearchParams({ hullId, showLocked: showLocked ? "1" : "0" });
  if (slotIndex !== null) query.set("slotIndex", String(slotIndex));
  const body = await getJson(`${base}/parts?${query}`);
  return body.parts as PartCard[];
}

export async function upgradeQuote(oldDesign: ShipDesign, next: ShipDesign, base = "/api/designs"): Promise<{ resources: number; ironium: number; boranium: number; germanium: number }> {
  const response = await fetch(`${base}/upgrade`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ old: oldDesign, next }),
  });
  const body = await read(response);
  if (!response.ok) throw new ApiError(text(body, "Upgrade cost failed."));
  return (body as { cost: { resources: number; ironium: number; boranium: number; germanium: number } }).cost;
}

export async function previewDesign(design: ShipDesign, base = "/api/designs", previewAs?: unknown): Promise<PreviewResult> {
  const response = await fetch(`${base}/preview`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(previewAs ? { ...design, previewAs } : design),
  });
  const body = await read(response);
  if (!response.ok) throw new ApiError(text(body, "Preview failed."));
  return body as PreviewResult;
}

export async function createDesign(design: ShipDesign, base = "/api/designs"): Promise<DesignSummary> {
  return sendDesign(base, "POST", design);
}

export async function updateDesign(design: ShipDesign, base = "/api/designs"): Promise<DesignSummary> {
  return sendDesign(`${base}/${encodeURIComponent(design.id)}`, "PUT", design);
}

export async function copyDesign(id: string, base = "/api/designs", name?: string): Promise<DesignSummary> {
  const response = await fetch(`${base}/${encodeURIComponent(id)}/copy`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(name ? { name } : {}),
  });
  const body = await read(response);
  if (!response.ok) throw new ApiError(text(body, "Copy failed."));
  return body as DesignSummary;
}

export async function deleteDesign(id: string, confirm: boolean, base = "/api/designs"): Promise<void> {
  const response = await fetch(`${base}/${encodeURIComponent(id)}${confirm ? "?confirm=destroy" : ""}`, { method: "DELETE" });
  const body = await read(response);
  if (!response.ok) throw new ApiError(text(body, "Delete failed."));
}

export async function fetchPacks(base: string): Promise<HullPack[]> {
  const body = await getJson(`${base}/hull-packs`);
  return body.packs as HullPack[];
}

export async function createPack(base: string, name: string): Promise<HullPack> {
  return sendJson(`${base}/hull-packs`, { name }) as Promise<HullPack>;
}

export async function renamePack(base: string, id: string, name: string): Promise<HullPack> {
  return sendJson(`${base}/hull-packs/${encodeURIComponent(id)}`, { name }, "PUT") as Promise<HullPack>;
}

export async function deletePack(base: string, id: string): Promise<void> {
  const response = await fetch(`${base}/hull-packs/${encodeURIComponent(id)}`, { method: "DELETE" });
  const body = await read(response);
  if (!response.ok) throw new ApiError(text(body, "Delete failed."));
}

export async function importPack(base: string, pack: unknown): Promise<HullPack> {
  return sendJson(`${base}/hull-packs/import`, pack) as Promise<HullPack>;
}

export async function saveHull(base: string, packId: string, document: unknown): Promise<HullPack> {
  return sendJson(`${base}/hull-packs/${encodeURIComponent(packId)}/hulls/${encodeURIComponent(idOf(document))}`, document, "PUT") as Promise<HullPack>;
}

export async function saveArt(base: string, packId: string, hullId: string, body: unknown): Promise<string> {
  const result = await sendJson(`${base}/hull-packs/${encodeURIComponent(packId)}/hulls/${encodeURIComponent(hullId)}/art`, body) as { image: string };
  return result.image;
}

async function sendDesign(path: string, method: "POST" | "PUT", design: ShipDesign): Promise<DesignSummary> {
  const response = await fetch(path, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(design),
  });
  const body = await read(response);
  if (!response.ok) throw new ApiError(text(body, "Save failed."));
  return body as DesignSummary;
}

async function sendJson(path: string, payload: unknown, method: "POST" | "PUT" = "POST"): Promise<Record<string, unknown>> {
  const response = await fetch(path, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const body = await read(response);
  if (!response.ok) throw new ApiError(text(body, "The request failed."));
  return body;
}

async function getJson(path: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const response = await fetch(path, init);
  const body = await read(response);
  if (!response.ok) throw new ApiError(text(body, "The designer could not load."));
  return body;
}

async function read(response: Response): Promise<Record<string, unknown>> {
  const textBody = await response.text();
  if (!textBody) return {};
  return JSON.parse(textBody) as Record<string, unknown>;
}

function text(body: Record<string, unknown>, fallback: string): string {
  if (Array.isArray(body.messages)) {
    const lines = body.messages.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const message = (item as { message?: unknown }).message;
      return typeof message === "string" ? [message] : [];
    });
    if (lines.length > 0) return lines.join(" ");
  }
  if (typeof body.message === "string" && body.message.length > 0) return body.message;
  if (body.reason === "generationFailed") return "The server failed while loading the designer.";
  if (body.reason === "notFound") return "The designer service is not available.";
  if (body.reason === "hullBuilderDisabledInGame") return "The hull builder is not available in a game.";
  return fallback;
}

function idOf(document: unknown): string {
  if (document && typeof document === "object" && typeof (document as { id?: unknown }).id === "string") {
    return (document as { id: string }).id;
  }
  return "hull";
}
