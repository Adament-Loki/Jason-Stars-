import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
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
    const files = readdirSync(src).filter((name) => name.endsWith(".ts"));
    assert.ok(files.length > 0);
    for (const name of files) {
      const source = readFileSync(join(src, name), "utf8");
      for (const banned of BANNED) {
        assert.equal(source.includes(banned), false, `${name} contains ${banned}`);
      }
    }
  });
});
