import type { ServerResponse } from "node:http";

export function sendJson(response: ServerResponse, status: number, body: unknown, cacheControl = "no-store"): void {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": cacheControl,
    "content-length": Buffer.byteLength(payload),
  });
  response.end(payload);
}
