import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const BANNED = [
  "Math.random",
  "Date",
  "console.",
  "process.",
  "node:fs",
  "node:http",
  "node:net",
  "node:crypto",
  "node:child_process",
];

describe("engine purity", () => {
  it("does not touch the clock, entropy, or I/O", () => {
    const src = join(dirname(fileURLToPath(import.meta.url)), "../src");
    const files = walk(src).filter((name) => name.endsWith(".ts"));
    assert.ok(files.length > 0);
    for (const path of files) {
      const source = readFileSync(path, "utf8");
      for (const banned of BANNED) {
        assert.equal(source.includes(banned), false, `${path} contains ${banned}`);
      }
    }
  });
});

function walk(directory: string): string[] {
  const files: string[] = [];
  for (const name of readdirSync(directory)) {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) files.push(...walk(path));
    else files.push(path);
  }
  return files;
}
