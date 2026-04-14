import { broadcast } from "../lib/feedManager.js";

const POLL_INTERVAL_MS = 6 * 60 * 60_000; // 6 hours

let timer: ReturnType<typeof setInterval> | null = null;
let cachedVbd: VbdRecord[] = [];

/** Return cached VBD data for new SSE clients. */
export function getCachedVbd(): VbdRecord[] {
  return cachedVbd;
}

interface VbdRecord {
  id: string;
  lat: number;
  lon: number;
  radiance: number;
  date: string;
}

function formatDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}${m}${day}`;
}

function getVbdUrl(date: Date): string {
  const ds = formatDate(date);
  return `https://eogdata.mines.edu/wwwdata/viirs_products/vbd/v23/global-saa/nightly/VBD_npp_${ds}.csv`;
}

function parseCsv(csv: string, date: string): VbdRecord[] {
  const lines = csv.trim().split("\n");
  if (lines.length < 2) return [];

  const header = lines[0].split(",");
  const latIdx = header.indexOf("Lat_DNB");
  const lonIdx = header.indexOf("Lon_DNB");
  const radIdx = header.indexOf("Rad_DNB");
  const qfIdx = header.indexOf("QF_Detect");

  if (latIdx === -1 || lonIdx === -1) return [];

  const records: VbdRecord[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(",");
    const qf = parseInt(cols[qfIdx], 10);
    if (qf !== 1) continue; // only confirmed boats

    const lat = parseFloat(cols[latIdx]);
    const lon = parseFloat(cols[lonIdx]);
    if (isNaN(lat) || isNaN(lon)) continue;

    records.push({
      id: `vbd:${i}:${date}`,
      lat,
      lon,
      radiance: parseFloat(cols[radIdx]) || 0,
      date,
    });
  }
  return records;
}

async function fetchForDate(date: Date): Promise<VbdRecord[] | null> {
  const url = getVbdUrl(date);
  const token = process.env.EOG_ACCESS_TOKEN;
  try {
    const headers: Record<string, string> = {};
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
    const res = await fetch(url, { headers });
    if (!res.ok) {
      if (res.status === 404) return null;
      // 302/redirect to auth page means we need a token
      if (res.status === 302 || res.status === 401 || res.status === 403) {
        if (!token) {
          console.warn("[vbd] EOG requires authentication — set EOG_ACCESS_TOKEN env var");
        } else {
          console.warn("[vbd] EOG token rejected (expired?)");
        }
        return null;
      }
      console.warn(`[vbd] HTTP ${res.status} for ${url}`);
      return null;
    }
    const text = await res.text();
    // Guard against auth redirect pages returned as 200
    if (text.includes("<!DOCTYPE") || text.includes("<html")) {
      if (!token) {
        console.warn("[vbd] EOG requires authentication — set EOG_ACCESS_TOKEN env var");
      }
      return null;
    }
    return parseCsv(text, formatDate(date));
  } catch (err) {
    console.warn("[vbd] fetch error:", (err as Error).message);
    return null;
  }
}

async function poll(): Promise<void> {
  try {
    // Try yesterday first (VIIRS has ~1 day lag)
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    let records = await fetchForDate(yesterday);

    // If 404, try the day before
    if (!records) {
      const dayBefore = new Date();
      dayBefore.setDate(dayBefore.getDate() - 2);
      records = await fetchForDate(dayBefore);
    }

    // Try 3 days ago as last resort
    if (!records) {
      const threeDaysAgo = new Date();
      threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);
      records = await fetchForDate(threeDaysAgo);
    }

    if (!records || records.length === 0) {
      console.log("[vbd] 0 boat detections");
      return;
    }

    const capped = records.slice(0, 3000); // cap for rendering perf
    cachedVbd = capped;
    console.log(`[vbd] ${capped.length} boat detections`);

    // Chunk into batches of 500 to keep SSE payloads under ~100KB
    const CHUNK = 500;
    for (let i = 0; i < capped.length; i += CHUNK) {
      broadcast("vbd", { timestamp: Date.now(), vbd: capped.slice(i, i + CHUNK) });
    }
  } catch (err) {
    console.warn("[vbd] poll error:", (err as Error).message);
  }
}

export function startVbdFeed(): void {
  if (timer) return;
  const token = process.env.EOG_ACCESS_TOKEN;
  if (!token) {
    console.warn("[vbd] EOG_ACCESS_TOKEN not set — VBD data requires authentication (register free at https://eogdata.mines.edu)");
  }
  console.log("[vbd] starting feed, polling every 6h");
  poll();
  timer = setInterval(poll, POLL_INTERVAL_MS);
}

export function stopVbdFeed(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
