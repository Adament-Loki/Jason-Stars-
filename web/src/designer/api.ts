import type { DesignMessage, DesignSpec, DesignSummary, ShipDesign } from "@jason-stars/contracts";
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
  available: boolean;
  reason: string | null;
};

export async function fetchDesigns(kind: "ship" | "starbase"): Promise<DesignSummary[]> {
  const body = await getJson(`/api/designs?kind=${kind}`);
  return body.designs as DesignSummary[];
}

export async function fetchHulls(): Promise<HullCard[]> {
  const body = await getJson("/api/designs/hulls");
  return body.hulls as HullCard[];
}

export async function fetchParts(hullId: string, slotIndex: number | null, showLocked: boolean): Promise<PartCard[]> {
  const query = new URLSearchParams({ hullId, showLocked: showLocked ? "1" : "0" });
  if (slotIndex !== null) query.set("slotIndex", String(slotIndex));
  const body = await getJson(`/api/designs/parts?${query}`);
  return body.parts as PartCard[];
}

export async function upgradeQuote(oldDesign: ShipDesign, next: ShipDesign): Promise<{ resources: number; ironium: number; boranium: number; germanium: number }> {
  const response = await fetch("/api/designs/upgrade", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ old: oldDesign, next }),
  });
  const body = await read(response);
  if (!response.ok) throw new ApiError(text(body, "Upgrade cost failed."));
  return (body as { cost: { resources: number; ironium: number; boranium: number; germanium: number } }).cost;
}

export async function previewDesign(design: ShipDesign): Promise<{ spec: DesignSpec; messages: DesignMessage[] }> {
  const response = await fetch("/api/designs/preview", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(design),
  });
  const body = await read(response);
  if (!response.ok) throw new ApiError(text(body, "Preview failed."));
  return body as { spec: DesignSpec; messages: DesignMessage[] };
}

export async function createDesign(design: ShipDesign): Promise<DesignSummary> {
  return sendDesign("/api/designs", "POST", design);
}

export async function updateDesign(design: ShipDesign): Promise<DesignSummary> {
  return sendDesign(`/api/designs/${encodeURIComponent(design.id)}`, "PUT", design);
}

export async function copyDesign(id: string, name?: string): Promise<DesignSummary> {
  const response = await fetch(`/api/designs/${encodeURIComponent(id)}/copy`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(name ? { name } : {}),
  });
  const body = await read(response);
  if (!response.ok) throw new ApiError(text(body, "Copy failed."));
  return body as DesignSummary;
}

export async function deleteDesign(id: string, confirm: boolean): Promise<void> {
  const response = await fetch(`/api/designs/${encodeURIComponent(id)}${confirm ? "?confirm=destroy" : ""}`, { method: "DELETE" });
  const body = await read(response);
  if (!response.ok) throw new ApiError(text(body, "Delete failed."));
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

async function getJson(path: string): Promise<Record<string, unknown>> {
  const response = await fetch(path);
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
  if (typeof body.message === "string" && body.message.length > 0) return body.message;
  if (body.reason === "generationFailed") return "The server failed while loading the designer.";
  if (body.reason === "notFound") return "The designer service is not available.";
  return fallback;
}
