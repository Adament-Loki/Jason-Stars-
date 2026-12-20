import type { Server } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { defaultDbPath } from "./db/open.js";

const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? "127.0.0.1";
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`PORT must be a TCP port between 1 and 65535. Got ${process.env.PORT ?? ""}`);
  process.exit(1);
}

const { createUniverseServer } = await loadServer();
const staticRoot = join(dirname(fileURLToPath(import.meta.url)), "../../web/dist");
const nodeEnv = process.env.NODE_ENV ?? "development";

let started: ReturnType<typeof createUniverseServer>;
try {
  started = createUniverseServer({
    staticRoot,
    nodeEnv,
    watchTech: nodeEnv !== "production",
    dbPath: defaultDbPath(),
    ...(process.env.BATTLE_LAB === "1" ? { battleLab: true } : {}),
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : "The API failed to start.");
  process.exit(1);
}

const library = started.tech.state();
if (!library.ready) {
  console.error(`tech library failed to load:\n${library.problems.join("\n")}`);
}

bind(started.server, port, host);

async function loadServer(): Promise<typeof import("./server.js")> {
  try {
    return await import("./server.js");
  } catch (error) {
    if (error instanceof Error) console.error(error.stack ?? error.message);
    else console.error(error);
    if (isMissingPackage(error)) {
      console.error("Install dependencies from the repository root with: npm install");
    }
    process.exit(1);
  }
}

function isMissingPackage(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ERR_MODULE_NOT_FOUND";
}

function bind(server: Server, listenPort: number, listenHost: string): void {
  let attempts = 0;
  server.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code === "EADDRINUSE" && attempts < 20) {
      attempts += 1;
      setTimeout(() => server.listen(listenPort, listenHost), 100);
      return;
    }
    if (error.code === "EADDRINUSE") {
      console.error(
        `port ${listenPort} is already in use on ${listenHost}. Stop the other API (another npm start or npm run dev), then run this again.`,
      );
    } else {
      console.error(error.message);
    }
    process.exit(1);
  });
  server.once("listening", () => {
    console.log(`listening on http://${listenHost}:${listenPort}`);
  });
  server.listen(listenPort, listenHost);
}
