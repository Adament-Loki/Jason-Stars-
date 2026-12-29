import { defaultDbPath, openDatabase } from "./open.js";
import { migrate } from "./migrate.js";

const path = defaultDbPath();
const db = openDatabase(path);
try {
  const ran = migrate(db);
  console.log(ran.length === 0 ? `migrations already applied: ${path}` : `applied ${ran.join(", ")} to ${path}`);
} finally {
  db.close();
}
