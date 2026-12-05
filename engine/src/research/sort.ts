export type SortableComponent = {
  path: string;
  id: string;
  name: string;
  category: string;
  stats: Readonly<Record<string, unknown>>;
};

const PRIMARY: Record<string, readonly string[]> = {
  Armor: ["armor"],
  Shield: ["shield"],
  BeamWeapon: ["power", "range"],
  Torpedo: ["power", "range", "accuracy"],
  Bomb: ["killRate", "structureDestroyRate", "unterraformRate", "minKillRate"],
  Engine: ["idealSpeed", "battleSpeedBonus", "maxSafeSpeed"],
  Scanner: ["scanRange", "scanRangePen"],
  PlanetaryScanner: ["scanRange", "scanRangePen"],
  PlanetaryDefense: ["defenseCoverage"],
  MineRobot: ["miningRate"],
  MineLayer: ["mineLayingRate"],
  Terraforming: ["ability"],
  Planetary: ["resetPlanet"],
  Orbital: ["packetSpeed", "safeRange", "safeHullMass", "interdictRange", "maxRange", "maxHullMass"],
  Electrical: ["cloakPercent", "torpedoJamming", "initiativeBonus", "beamBonus", "torpedoBonus", "reduceMovement", "movementBonus", "fuelGeneration"],
  Mechanical: ["cargoBonus", "fuelBonus", "shipRepair", "beamDefense", "armor"],
};

const UNLIMITED = new Set(["safeRange", "safeHullMass", "maxRange", "maxHullMass", "dockCapacity"]);

export function assignSortNumbers(parts: readonly SortableComponent[]): Map<string, number> {
  const groups = new Map<string, SortableComponent[]>();
  for (const part of parts) {
    const list = groups.get(part.category) ?? [];
    list.push(part);
    groups.set(part.category, list);
  }
  const numbers = new Map<string, number>();
  for (const list of groups.values()) {
    const ordered = [...list].sort(compareComponents);
    for (let index = 0; index < ordered.length; index += 1) {
      const part = ordered[index];
      if (part) numbers.set(part.path, index + 1);
    }
  }
  return numbers;
}

export function categoriesTouched(before: ReadonlyMap<string, string>, after: ReadonlyMap<string, string>): Set<string> {
  const dirty = new Set<string>();
  const paths = new Set([...before.keys(), ...after.keys()]);
  for (const path of paths) {
    if (!isComponentPath(path)) continue;
    const left = before.has(path) ? parseComponent(path, before.get(path) ?? "") : null;
    const right = after.has(path) ? parseComponent(path, after.get(path) ?? "") : null;
    if (!left && right) dirty.add(right.category);
    else if (left && !right) dirty.add(left.category);
    else if (left && right) {
      if (left.category !== right.category) {
        dirty.add(left.category);
        dirty.add(right.category);
      } else if (!sameRank(left, right)) dirty.add(right.category);
    }
  }
  return dirty;
}

export function applySortNumbers(files: ReadonlyMap<string, string>, categories: ReadonlySet<string>): Map<string, string> {
  const changed = new Map<string, string>();
  if (categories.size === 0) return changed;
  const parts: ParsedComponent[] = [];
  for (const [path, text] of files) {
    if (!isComponentPath(path)) continue;
    const part = parseComponent(path, text);
    if (!part || !categories.has(part.category)) continue;
    parts.push(part);
  }
  const numbers = assignSortNumbers(parts);
  for (const part of parts) {
    const next = numbers.get(part.path);
    const text = files.get(part.path);
    if (next === undefined || text === undefined || part.sortNumber === next) continue;
    changed.set(part.path, withSortNumber(text, next));
  }
  return changed;
}

export function withSortNumber(text: string, sortNumber: number): string {
  if (/"sortNumber"\s*:/.test(text)) return text.replace(/("sortNumber"\s*:\s*)-?\d+/, `$1${sortNumber}`);
  const inserted = text.replace(/("category"\s*:\s*"[^"]*"\s*,)/, `$1\n  "sortNumber": ${sortNumber},`);
  if (inserted !== text) return inserted;
  return text.replace(/(\{\s*\n)/, `$1  "sortNumber": ${sortNumber},\n`);
}

function compareComponents(a: SortableComponent, b: SortableComponent): number {
  const delta = compareRank(rankOf(a), rankOf(b));
  if (delta !== 0) return delta;
  const name = a.name.localeCompare(b.name);
  if (name !== 0) return name;
  return a.id.localeCompare(b.id);
}

function sameRank(left: SortableComponent, right: SortableComponent): boolean {
  return compareRank(rankOf(left), rankOf(right)) === 0;
}

function rankOf(part: SortableComponent): number[] {
  const keys = PRIMARY[part.category] ?? [];
  const rank = keys.map((key) => statNumber(part.stats, key));
  let extra = 0;
  for (const [key, value] of Object.entries(part.stats)) {
    if (keys.includes(key)) continue;
    extra += statNumber({ [key]: value }, key);
  }
  rank.push(extra);
  return rank;
}

function compareRank(left: readonly number[], right: readonly number[]): number {
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const delta = (left[index] ?? 0) - (right[index] ?? 0);
    if (delta !== 0) return delta;
  }
  return 0;
}

function statNumber(stats: Readonly<Record<string, unknown>>, key: string): number {
  const value = stats[key];
  if (value === true) return 1;
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  if (value < 0 && UNLIMITED.has(key)) return 1_000_000;
  return value;
}

function isComponentPath(path: string): boolean {
  return path.startsWith("components/") && path.endsWith(".json");
}

type ParsedComponent = SortableComponent & { sortNumber: number | null };

function parseComponent(path: string, text: string): ParsedComponent | null {
  let document: unknown;
  try {
    document = JSON.parse(text) as unknown;
  } catch {
    return null;
  }
  if (!document || typeof document !== "object" || Array.isArray(document)) return null;
  const source = document as Record<string, unknown>;
  if (typeof source.id !== "string" || typeof source.category !== "string") return null;
  const stats = source.stats;
  return {
    path,
    id: source.id,
    name: typeof source.name === "string" ? source.name : source.id,
    category: source.category,
    stats: stats && typeof stats === "object" && !Array.isArray(stats) ? (stats as Record<string, unknown>) : {},
    sortNumber: typeof source.sortNumber === "number" ? source.sortNumber : null,
  };
}
