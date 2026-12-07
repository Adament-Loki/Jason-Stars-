import { existsSync, readFileSync, readdirSync, statSync, watch, type FSWatcher } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { buildLibrary, type LibraryBuild, type LibraryFile, type LibraryRules, type TechRegistry } from "@jason-stars/engine/research";

export type TechLibraryState = {
  ready: boolean;
  registry: TechRegistry | null;
  problems: string[];
  warnings: string[];
};

export type TechLibrary = {
  root: string;
  state(): TechLibraryState;
  reload(): void;
  stop(): void;
};

const cache = new Map<string, TechLibrary>();

export function defaultTechRoot(): string {
  const besideSource = join(dirname(fileURLToPath(import.meta.url)), "../../tech-tree/scale42");
  if (existsSync(besideSource)) return besideSource;
  const fromCwd = [join(process.cwd(), "tech-tree/scale42"), join(process.cwd(), "../tech-tree/scale42")];
  return fromCwd.find((candidate) => existsSync(candidate)) ?? besideSource;
}

export function loadTechLibrary(root: string, rules: LibraryRules = "strict"): LibraryBuild {
  const read = readLibraryFiles(root);
  const built = buildLibrary(read.files, rules);
  if (read.problems.length === 0) return built;
  if (!built.ok) return { ok: false, problems: [...read.problems, ...built.problems], warnings: built.warnings };
  return { ok: false, problems: read.problems, warnings: built.warnings };
}

export function readLibraryFiles(root: string): { files: LibraryFile[]; problems: string[] } {
  const files: LibraryFile[] = [];
  const problems: string[] = [];
  const wanted = [
    ...walkJson(join(root, "components")),
    ...walkJson(join(root, "hulls")),
    join(root, "slot-types.json"),
    join(root, "research-costs.json"),
    join(root, "research.config.json"),
    join(root, "design.config.json"),
    join(root, "trait-map.json"),
    join(root, "schema", "component.schema.json"),
    join(root, "schema", "hull.schema.json"),
  ];
  for (const file of wanted) {
    if (!statSync(file, { throwIfNoEntry: false })?.isFile()) continue;
    const relativePath = relative(root, file).split(sep).join("/");
    let text: string;
    try {
      text = readFileSync(file, "utf8");
    } catch (error) {
      const message = error instanceof Error ? error.message : "unreadable";
      problems.push(`${relativePath}: ${message}`);
      continue;
    }
    try {
      files.push({ relativePath, document: JSON.parse(text) as unknown });
    } catch {
      problems.push(`${relativePath}: invalid JSON`);
    }
  }
  return { files, problems };
}

export function openTechLibrary(root: string, options: { watch?: boolean; cache?: boolean } = {}): TechLibrary {
  const resolved = resolve(root);
  const useCache = options.cache !== false && options.watch !== true;
  const existing = useCache ? cache.get(resolved) : undefined;
  if (existing) return existing;

  let registry: TechRegistry | null = null;
  let problems: string[] = [];
  let warnings: string[] = [];
  const apply = (result: LibraryBuild) => {
    if (result.ok) {
      registry = result.registry;
      problems = [];
      warnings = result.warnings;
      return;
    }
    if (registry) {
      problems = result.problems;
      warnings = result.warnings;
      return;
    }
    problems = result.problems;
    warnings = result.warnings;
  };
  apply(safeLoad(resolved));

  let timer: ReturnType<typeof setTimeout> | undefined;
  let watcher: FSWatcher | undefined;
  const library: TechLibrary = {
    root: resolved,
    state: () => ({ ready: registry !== null, registry, problems, warnings }),
    reload: () => apply(safeLoad(resolved)),
    stop: () => {
      if (timer) clearTimeout(timer);
      watcher?.close();
    },
  };
  if (options.watch) {
    try {
      watcher = watch(resolved, { recursive: true }, () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          try {
            library.reload();
          } catch (error) {
            console.error(`tech library reload failed: ${errorText(error)}`);
          }
        }, 40);
      });
      watcher.on("error", (error: unknown) => {
        console.error(`tech library watch stopped: ${errorText(error)}`);
        try {
          watcher?.close();
        } catch {
          // The watcher may already be closed after the error.
        }
        watcher = undefined;
      });
    } catch (error) {
      console.error(`tech library watch stopped: ${errorText(error)}`);
    }
  }
  if (useCache && registry) cache.set(resolved, library);
  return library;
}

export function resolveTechEditorFlag(registry: TechRegistry | null, env: NodeJS.ProcessEnv): boolean {
  if (env.FEATURE_TECH_EDITOR === "true") return true;
  if (env.FEATURE_TECH_EDITOR === "false") return false;
  return registry?.config.featureFlags.FEATURE_TECH_EDITOR ?? false;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "watch failed";
}

function safeLoad(root: string): LibraryBuild {
  try {
    return loadTechLibrary(root);
  } catch (error) {
    const message = error instanceof Error ? error.message : "tech library failed to load";
    return { ok: false, problems: [message], warnings: [] };
  }
}

function walkJson(directory: string): string[] {
  if (!statSync(directory, { throwIfNoEntry: false })?.isDirectory()) return [];
  const files: string[] = [];
  for (const name of readdirSync(directory)) {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) files.push(...walkJson(path));
    else if (name.endsWith(".json")) files.push(path);
  }
  return files;
}
