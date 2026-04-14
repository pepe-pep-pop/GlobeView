import type { BriefingResult } from "./types.js";

interface CacheEntry {
  result: BriefingResult;
  expiresAt: number;
}

const store = new Map<string, CacheEntry>();

function prune(now: number): void {
  for (const [k, v] of store) {
    if (v.expiresAt <= now) store.delete(k);
  }
}

export function get(hashKey: string): BriefingResult | null {
  const now = Date.now();
  const entry = store.get(hashKey);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    store.delete(hashKey);
    return null;
  }
  return entry.result;
}

export function set(
  hashKey: string,
  result: BriefingResult,
  ttlMs: number = 4 * 60 * 1000,
): void {
  const now = Date.now();
  prune(now);
  store.set(hashKey, { result, expiresAt: now + ttlMs });
}
