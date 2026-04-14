import { broadcast } from "../lib/feedManager.js";

const CELESTRAK_URL =
  "https://celestrak.org/NORAD/elements/gp.php?GROUP=visual&FORMAT=JSON";
const REFRESH_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes

let timer: ReturnType<typeof setInterval> | null = null;
let cachedOmm: unknown[] = [];

async function fetchOmm(): Promise<void> {
  try {
    const res = await fetch(CELESTRAK_URL);
    if (!res.ok) {
      console.warn(`[celestrak] HTTP ${res.status}`);
      return;
    }
    cachedOmm = (await res.json()) as unknown[];
    console.log(`[celestrak] ${cachedOmm.length} satellites`);
    broadcast("satellites", { timestamp: Date.now(), omm: cachedOmm });
  } catch (err) {
    console.warn("[celestrak] fetch error:", (err as Error).message);
  }
}

export function getCachedOmm(): unknown[] {
  return cachedOmm;
}

export function startCelestrakFeed(): void {
  if (timer) return;
  console.log("[celestrak] starting feed, refreshing every 30min");
  fetchOmm(); // immediate first fetch
  timer = setInterval(fetchOmm, REFRESH_INTERVAL_MS);
}

export function stopCelestrakFeed(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
