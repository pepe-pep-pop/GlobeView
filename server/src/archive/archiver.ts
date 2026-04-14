import { getDb } from "./db.js";

interface RawRow {
  ts: number;
  event: string;
  data: string;
}

const queue: RawRow[] = [];
const MAX_QUEUE = 5000;
let flushTimer: NodeJS.Timeout | null = null;

/** Enqueue a raw SSE event for archival. Non-blocking. */
export function archiveEvent(event: string, data: unknown): void {
  queue.push({ ts: Date.now(), event, data: JSON.stringify(data) });
  if (queue.length >= MAX_QUEUE) flush();
}

export function startFlushLoop(intervalMs = 1000): void {
  if (flushTimer) return;
  flushTimer = setInterval(flush, intervalMs);
}

export function stopFlushLoop(): void {
  if (flushTimer) {
    clearInterval(flushTimer);
    flushTimer = null;
  }
  flush();
}

function flush(): void {
  if (queue.length === 0) return;
  const batch = queue.splice(0);
  try {
    const db = getDb();
    const stmt = db.prepare(
      "INSERT INTO raw_events (ts, event, data) VALUES (?, ?, ?)",
    );
    const insertMany = db.transaction((rows: RawRow[]) => {
      for (const r of rows) stmt.run(r.ts, r.event, r.data);
    });
    insertMany(batch);
  } catch (err) {
    console.error("[archive] flush failed:", (err as Error).message);
  }
}
