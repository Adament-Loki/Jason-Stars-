import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseGameConfig, type BattlePlan, type GameConfig } from "@jason-stars/contracts";
import { loadBundle, type RulesBundle } from "@jason-stars/engine/game";

export function techRoot(): string {
  return join(dirname(fileURLToPath(import.meta.url)), "../../../tech-tree/scale42");
}

export function loadSoakRules(): RulesBundle {
  const root = techRoot();
  const libraryFiles = walk(root)
    .filter((path) => path.endsWith(".json"))
    .map((path) => ({
      relativePath: path.slice(root.length + 1).replaceAll("\\", "/"),
      document: JSON.parse(readFileSync(path, "utf8")) as unknown,
    }))
    .filter((file) => file.relativePath !== "battle.config.json" && file.relativePath !== "game.config.json" && !file.relativePath.startsWith("battle/plan-templates/"));
  const loaded = loadBundle({
    libraryFiles,
    battleConfig: JSON.parse(readFileSync(join(root, "battle.config.json"), "utf8")) as unknown,
    gameConfig: JSON.parse(readFileSync(join(root, "game.config.json"), "utf8")) as unknown,
    planTemplates: loadPlans(root),
  });
  if (!loaded.ok) throw new Error(loaded.problems.join("; "));
  return loaded.bundle;
}

export function loadSoakConfig(): GameConfig {
  const parsed = parseGameConfig(JSON.parse(readFileSync(join(techRoot(), "game.config.json"), "utf8")) as unknown);
  if (!parsed.ok) throw new Error(parsed.problems.map((problem) => problem.message).join("; "));
  return parsed.value;
}

function loadPlans(root: string): BattlePlan[] {
  const directory = join(dirname(fileURLToPath(import.meta.url)), "../../../engine/src/battle/plan-templates");
  void root;
  return readdirSync(directory)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => JSON.parse(readFileSync(join(directory, name), "utf8")) as BattlePlan);
}

function walk(directory: string): string[] {
  const files: string[] = [];
  for (const name of readdirSync(directory)) {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) files.push(...walk(path));
    else files.push(path);
  }
  return files;
}
