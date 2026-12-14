import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Connect, Plugin, PreviewServer, ViteDevServer } from "vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const here = fileURLToPath(new URL(".", import.meta.url));
const imageRoot = path.resolve(here, "../tech-tree/scale42/images");
const raceImageRoot = path.resolve(here, "../race-icons/images");
const TECH_IMAGE = /^\/images\/(?:components|hulls)(?:\/128)?\/[a-z0-9]+(?:-[a-z0-9]+)*\.png$/;
const RACE_IMAGE = /^\/images\/races\/(?:(?:portraits|sigils)(?:\/(?:128|32|16))?\/race-(?:0[1-9]|1\d|2[0-5])|sigils(?:\/(?:128|32|16))?\/generic-(?:0[1-9]|1[0-9]|20))\.png$/;

function attachTechImages(server: ViteDevServer | PreviewServer): void {
  server.middlewares.use(serveTechImage);
}

function sendTile(
  root: string,
  relative: string,
  request: Connect.IncomingMessage,
  response: Connect.ServerResponse,
  next: Connect.NextFunction,
): void {
  const file = path.resolve(root, relative);
  if (file !== root && !file.startsWith(`${root}${path.sep}`)) {
    next();
    return;
  }
  void stat(file).then((info) => {
    if (!info.isFile()) {
      next();
      return;
    }
    response.statusCode = 200;
    response.setHeader("content-type", "image/png");
    response.setHeader("content-length", info.size);
    response.setHeader("cache-control", "public, max-age=86400");
    if (request.method === "HEAD") {
      response.end();
      return;
    }
    createReadStream(file).pipe(response);
  }).catch(() => next());
}

function serveTechImage(request: Connect.IncomingMessage, response: Connect.ServerResponse, next: Connect.NextFunction): void {
  const url = (request.url ?? "").split("?")[0] ?? "";
  if (TECH_IMAGE.test(url)) {
    sendTile(imageRoot, url.slice("/images/".length), request, response, next);
    return;
  }
  if (RACE_IMAGE.test(url)) {
    sendTile(raceImageRoot, url.slice("/images/races/".length), request, response, next);
    return;
  }
  next();
}

function techImages(): Plugin {
  return {
    name: "tech-images",
    configureServer: attachTechImages,
    configurePreviewServer: attachTechImages,
  };
}

export default defineConfig({
  plugins: [techImages(), react()],
  define: {
    __FEATURE_TECH_EDITOR__: JSON.stringify(process.env.FEATURE_TECH_EDITOR === "true"),
  },
  resolve: {
    alias: {
      "@jason-stars/contracts": path.join(here, "../contracts/src/index.ts"),
      "@jason-stars/engine/race": path.join(here, "../engine/src/race/index.ts"),
      "@jason-stars/engine/research/client": path.join(here, "../engine/src/research/client.ts"),
      "@jason-stars/engine/events/client": path.join(here, "../engine/src/events/client.ts"),
      "@jason-stars/engine/design/client": path.join(here, "../engine/src/design/client.ts"),
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    proxy: {
      "/api": "http://127.0.0.1:3001",
      "/images": "http://127.0.0.1:3001",
    },
  },
});
