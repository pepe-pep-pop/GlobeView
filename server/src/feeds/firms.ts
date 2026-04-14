import { broadcast } from "../lib/feedManager.js";

const POLL_INTERVAL_MS = 10 * 60_000; // 10 minutes

let timer: ReturnType<typeof setInterval> | null = null;
let cachedFires: FireRecord[] = [];

/** Return cached fire data for new SSE clients. */
export function getCachedFires(): FireRecord[] {
  return cachedFires;
}

function getFirmsUrl(): string | null {
  const key = process.env.FIRMS_MAP_KEY;
  if (!key) return null;
  return `https://firms.modaps.eosdis.nasa.gov/api/area/csv/${key}/VIIRS_SNPP_NRT/world/1`;
}

interface FireRecord {
  id: string;
  lat: number;
  lon: number;
  brightness: number;
  confidence: string;
  acqDate: string;
  acqTime: string;
}

function parseCsv(csv: string): FireRecord[] {
  const lines = csv.trim().split("\n");
  if (lines.length < 2) return [];

  const header = lines[0].split(",");
  const latIdx = header.indexOf("latitude");
  const lonIdx = header.indexOf("longitude");
  const brightIdx = header.indexOf("bright_ti4");
  const confIdx = header.indexOf("confidence");
  const dateIdx = header.indexOf("acq_date");
  const timeIdx = header.indexOf("acq_time");

  if (latIdx === -1 || lonIdx === -1) return [];

  const fires: FireRecord[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(",");
    const lat = parseFloat(cols[latIdx]);
    const lon = parseFloat(cols[lonIdx]);
    if (isNaN(lat) || isNaN(lon)) continue;

    fires.push({
      id: `fire:${i}:${cols[dateIdx]}:${cols[timeIdx]}`,
      lat,
      lon,
      brightness: parseFloat(cols[brightIdx]) || 0,
      confidence: cols[confIdx] || "unknown",
      acqDate: cols[dateIdx] || "",
      acqTime: cols[timeIdx] || "",
    });
  }
  return fires;
}

async function poll(): Promise<void> {
  const url = getFirmsUrl();
  if (!url) return;

  try {
    const res = await fetch(url);
    if (!res.ok) {
      console.warn(`[firms] HTTP ${res.status}`);
      return;
    }
    const csv = await res.text();
    const fires = parseCsv(csv).slice(0, 5000); // cap for rendering perf
    cachedFires = fires;
    console.log(`[firms] ${fires.length} fire hotspots`);
    // Chunk into batches of 500 to keep SSE payloads under ~100KB
    const CHUNK = 500;
    for (let i = 0; i < fires.length; i += CHUNK) {
      broadcast("fires", { timestamp: Date.now(), fires: fires.slice(i, i + CHUNK) });
    }
  } catch (err) {
    console.warn("[firms] poll error:", (err as Error).message);
  }
}

export function startFirmsFeed(): void {
  if (timer) return;
  const url = getFirmsUrl();
  if (!url) {
    console.warn("[firms] FIRMS_MAP_KEY not set — fire layer disabled");
    return;
  }
  console.log("[firms] starting feed, polling every 10min");
  poll();
  timer = setInterval(poll, POLL_INTERVAL_MS);
}

export function stopFirmsFeed(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
