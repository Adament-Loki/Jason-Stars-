import { existsSync, unlinkSync } from "node:fs";
import { defaultDbPath, openDatabase } from "./open.js";
import { migrate } from "./migrate.js";

const path = defaultDbPath();
if (path === ":memory:") {
  console.error("db:reset needs a file database. JASON_STARS_DB is :memory:.");
  process.exit(1);
}

for (const file of [path, `${path}-wal`, `${path}-shm`]) {
  if (existsSync(file)) unlinkSync(file);
}

const db = openDatabase(path);
try {
  const ran = migrate(db);
  console.log(`reset ${path}${ran.length === 0 ? "" : ` (${ran.join(", ")})`}`);
} finally {
  db.close();
}
