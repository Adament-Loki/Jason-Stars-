import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createUniverseServer } from "./server.js";

const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? "127.0.0.1";
const staticRoot = join(dirname(fileURLToPath(import.meta.url)), "../../web/dist");

const nodeEnv = process.env.NODE_ENV ?? "development";
const { server } = createUniverseServer({
  staticRoot,
  nodeEnv,
  watchTech: nodeEnv !== "production",
});

server.listen(port, host, () => {
  console.log(`listening on http://${host}:${port}`);
});
