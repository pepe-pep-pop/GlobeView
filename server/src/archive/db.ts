import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// better-sqlite3 is loaded dynamically so the server runs fine without it
// installed when ARCHIVE_ENABLED is unset.
type Database = {
  exec(sql: string): void;
  prepare(sql: string): {
    run(...params: unknown[]): { changes: number; lastInsertRowid: number | bigint };
    all(...params: unknown[]): unknown[];
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  transaction<T extends (...args: any[]) => any>(fn: T): T;
  close(): void;
  pragma(name: string, opts?: { simple?: boolean }): unknown;
};

let db: Database | null = null;

export async function openDb(path: string): Promise<Database> {
  if (db) return db;
  // @ts-expect-error — optional dep, only installed when ARCHIVE_ENABLED=1
  const mod = await import("better-sqlite3").catch((err) => {
    throw new Error(
      `[archive] better-sqlite3 not installed. Run 'cd server && npm install better-sqlite3' before enabling ARCHIVE_ENABLED. (${(err as Error).message})`,
    );
  });
  const BetterSqlite3 = (mod as { default: new (path: string) => Database }).default;
  db = new BetterSqlite3(path);
  db.pragma("journal_mode = WAL");
  db.pragma("synchronous = NORMAL");

  const here = dirname(fileURLToPath(import.meta.url));
  const schema = readFileSync(resolve(here, "schema.sql"), "utf8");
  db.exec(schema);

  return db;
}

export function getDb(): Database {
  if (!db) throw new Error("[archive] db not opened; call openDb first");
  return db;
}

export function closeDb(): void {
  if (db) {
    db.close();
    db = null;
  }
}
