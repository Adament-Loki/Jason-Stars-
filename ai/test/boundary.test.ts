import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ALLOWED = [
  "@jason-stars/contracts",
  "@jason-stars/engine",
  "@jason-stars/engine/design",
  "@jason-stars/engine/research",
  "@jason-stars/engine/game/client",
  "@jason-stars/engine/events/client",
  "@jason-stars/engine/battle",
];

describe("ai boundary", () => {
  it("imports only contracts and approved pure engine entry points", () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), "../src");
    for (const file of walk(root)) {
      const source = readFileSync(file, "utf8");
      assert.equal(source.includes("GameState"), false, file);
      assert.equal(source.includes("@jason-stars/backend"), false, file);
      for (const match of source.matchAll(/from\s+"([^"]+)"/g)) {
        const spec = match[1] ?? "";
        if (spec.startsWith(".") || spec.startsWith("node:")) continue;
        assert.equal(ALLOWED.includes(spec), true, `${file} imports ${spec}`);
      }
    }
  });
});

function walk(directory: string): string[] {
  const files: string[] = [];
  for (const name of readdirSync(directory)) {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) files.push(...walk(path));
    else if (path.endsWith(".ts")) files.push(path);
  }
  return files;
}
