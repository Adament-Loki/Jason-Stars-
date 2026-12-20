import { mkdirSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

export function defaultDbPath(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.JASON_STARS_DB;
  if (configured === ":memory:") return ":memory:";
  if (configured && configured.length > 0) return isAbsolute(configured) ? configured : resolve(repoRoot, configured);
  return join(repoRoot, "data", "jason-stars.sqlite");
}

export function openDatabase(path: string): Database.Database {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  return db;
}
