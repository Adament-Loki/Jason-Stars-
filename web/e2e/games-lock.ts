import { randomUUID } from "node:crypto";
import { closeSync, openSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

const LOCK = "/tmp/jason-stars-games-e2e.lock";
const STALE_MS = 120_000;

/** Launcher tests share one SQLite file. This keeps them from deleting each other's games and races. */
export async function withGamesLock(run: () => Promise<void>): Promise<void> {
  const token = await acquire();
  try {
    await run();
  } finally {
    release(token);
  }
}

async function acquire(): Promise<string> {
  const token = randomUUID();
  for (;;) {
    try {
      const fd = openSync(LOCK, "wx");
      writeFileSync(fd, token);
      closeSync(fd);
      return token;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      try {
        if (Date.now() - statSync(LOCK).mtimeMs > STALE_MS) unlinkSync(LOCK);
      } catch {
        // Another test removed or replaced the lock.
      }
      await delay(50);
    }
  }
}

function release(token: string): void {
  try {
    if (readFileSync(LOCK, "utf8") === token) unlinkSync(LOCK);
  } catch {
    // The lock was already cleared.
  }
}
