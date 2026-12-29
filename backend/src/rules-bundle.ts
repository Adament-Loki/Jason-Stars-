import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadBundle, type RulesBundle } from "@jason-stars/engine/game";
import { loadPlanTemplates } from "./battle-store.js";
import { readLibraryFiles } from "./tech-library.js";

export function loadRulesBundle(root: string): { ok: true; bundle: RulesBundle } | { ok: false; problems: string[] } {
  const library = readLibraryFiles(root);
  if (library.problems.length > 0) return { ok: false, problems: library.problems };
  return loadBundle({
    libraryFiles: library.files,
    battleConfig: JSON.parse(readFileSync(join(root, "battle.config.json"), "utf8")) as unknown,
    gameConfig: JSON.parse(readFileSync(join(root, "game.config.json"), "utf8")) as unknown,
    planTemplates: loadPlanTemplates(),
  });
}
