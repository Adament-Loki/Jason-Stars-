import type { BattlePlan } from "@jason-stars/contracts";
import { parseGameConfig, type GameConfig } from "@jason-stars/contracts";
import { canonicalJson } from "../battle/seed.js";
import { parseDesignConfig, type DesignConfig } from "../design/config.js";
import { sha256Hex } from "../design/sha256.js";
import { buildLibrary, type LibraryFile, type TechRegistry } from "../research/library.js";

export type RulesFile = { relativePath: string; document: unknown };

export type RulesBundle = {
  hash: string;
  body: string;
  files: readonly RulesFile[];
  registry: TechRegistry;
  designConfig: DesignConfig;
  gameConfig: GameConfig;
  planTemplates: BattlePlan[];
};

/** SHA-256 of the canonical JSON of the rules documents, sorted by path. */
export function rulesVersion(files: readonly RulesFile[]): string {
  const sorted = [...files].sort((left, right) => left.relativePath < right.relativePath ? -1 : left.relativePath > right.relativePath ? 1 : 0);
  return sha256Hex(new TextEncoder().encode(canonicalJson(sorted)));
}

export function loadBundle(input: {
  libraryFiles: readonly LibraryFile[];
  battleConfig: unknown;
  gameConfig: unknown;
  planTemplates: BattlePlan[];
}): { ok: true; bundle: RulesBundle } | { ok: false; problems: string[] } {
  const built = buildLibrary(input.libraryFiles);
  if (!built.ok) return { ok: false, problems: built.problems };
  const design = built.registry.designConfig ?? parsedDesign(input.libraryFiles);
  if (!design) return { ok: false, problems: ["design.config.json is missing from the rules bundle"] };
  const game = parseGameConfig(input.gameConfig);
  if (!game.ok) return { ok: false, problems: game.problems.map((problem) => `${problem.path}: ${problem.message}`) };
  const files: RulesFile[] = [
    ...input.libraryFiles.map((file) => ({ relativePath: file.relativePath, document: file.document })),
    { relativePath: "battle.config.json", document: input.battleConfig },
    { relativePath: "game.config.json", document: input.gameConfig },
    ...input.planTemplates.map((plan) => ({ relativePath: `battle/plan-templates/${plan.id}.json`, document: plan })),
  ];
  const body = canonicalJson([...files].sort((left, right) => left.relativePath < right.relativePath ? -1 : left.relativePath > right.relativePath ? 1 : 0));
  return {
    ok: true,
    bundle: {
      hash: sha256Hex(new TextEncoder().encode(body)),
      body,
      files,
      registry: built.registry,
      designConfig: design,
      gameConfig: game.value,
      planTemplates: input.planTemplates.map((plan) => ({ ...plan })),
    },
  };
}

function parsedDesign(files: readonly LibraryFile[]): DesignConfig | null {
  const file = files.find((item) => item.relativePath.endsWith("design.config.json"));
  if (!file) return null;
  const parsed = parseDesignConfig(file.document);
  return parsed.ok ? parsed.config : null;
}
