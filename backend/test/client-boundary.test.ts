import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

describe("client boundary", () => {
  it("imports only the public race designer, not hidden game state", () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), "../../web");
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    assert.equal(deps["@jason-stars/engine"], "*");

    for (const file of walk(join(root, "src"))) {
      const source = readFileSync(file, "utf8");
      assert.equal(source.includes("createUniverse"), false, file);
      assert.equal(/@jason-stars\/engine(?!\/(race|research\/client|events\/client|design\/client|game\/client))/.test(source), false, file);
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
