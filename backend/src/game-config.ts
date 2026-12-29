import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseGameConfig, type GameConfig } from "@jason-stars/contracts";
import { defaultTechRoot } from "./tech-library.js";

export function loadGameConfig(root = defaultTechRoot()): GameConfig {
  const path = join(root, "game.config.json");
  const parsed = parseGameConfig(JSON.parse(readFileSync(path, "utf8")) as unknown);
  if (!parsed.ok) {
    throw new Error(`game.config.json is invalid:\n${parsed.problems.map((problem) => `${problem.path}: ${problem.message}`).join("\n")}`);
  }
  return parsed.value;
}
