import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type Database from "better-sqlite3";

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), "../../migrations");

export function migrate(db: Database.Database, directory = migrationsDir): string[] {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL
  )`);
  const applied = new Set(
    db.prepare("SELECT version FROM schema_migrations").all().map((row) => (row as { version: string }).version),
  );
  const files = readdirSync(directory).filter((name) => name.endsWith(".sql")).sort();
  const ran: string[] = [];
  const insert = db.prepare("INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)");
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = readFileSync(join(directory, file), "utf8");
    const apply = db.transaction(() => {
      db.exec(sql);
      insert.run(file, new Date().toISOString());
    });
    apply();
    ran.push(file);
  }
  return ran;
}
