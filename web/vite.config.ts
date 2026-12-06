import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const here = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  plugins: [react()],
  define: {
    __FEATURE_TECH_EDITOR__: JSON.stringify(process.env.FEATURE_TECH_EDITOR === "true"),
  },
  resolve: {
    alias: {
      "@jason-stars/contracts": path.join(here, "../contracts/src/index.ts"),
      "@jason-stars/engine/race": path.join(here, "../engine/src/race/index.ts"),
      "@jason-stars/engine/research/client": path.join(here, "../engine/src/research/client.ts"),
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
