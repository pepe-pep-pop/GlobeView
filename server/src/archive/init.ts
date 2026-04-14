import { resolve } from "node:path";
import { registerArchiveHook } from "../lib/feedManager.js";
import { openDb, closeDb } from "./db.js";
import { archiveEvent, startFlushLoop, stopFlushLoop } from "./archiver.js";

/**
 * Initialize the Phase 7 archive. No-op unless ARCHIVE_ENABLED=1 is set.
 *
 * When enabled:
 *   - opens SQLite at ARCHIVE_DB_PATH (default: ./archive.db)
 *   - applies schema.sql
 *   - registers a hook in feedManager so every broadcast() enqueues into the archive
 *   - starts a 1 s flush loop
 *
 * Disable by simply not setting ARCHIVE_ENABLED. The broadcast hot path
 * pays zero overhead when the hook is not registered.
 */
export async function initArchive(): Promise<void> {
  if (process.env.ARCHIVE_ENABLED !== "1") {
    console.log("[archive] disabled (set ARCHIVE_ENABLED=1 to enable)");
    return;
  }

  const dbPath = resolve(process.env.ARCHIVE_DB_PATH ?? "./archive.db");
  try {
    await openDb(dbPath);
  } catch (err) {
    console.error("[archive] failed to open DB:", (err as Error).message);
    console.error("[archive] archive DISABLED for this session");
    return;
  }

  registerArchiveHook(archiveEvent);
  startFlushLoop(1000);
  console.log(`[archive] enabled — writing to ${dbPath}`);

  const shutdown = () => {
    stopFlushLoop();
    closeDb();
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}
