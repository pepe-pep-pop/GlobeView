import { broadcast } from "../lib/feedManager.js";

const USGS_URL =
  "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson";
const POLL_INTERVAL_MS = 60_000; // 1 minute

let timer: ReturnType<typeof setInterval> | null = null;

interface QuakeRecord {
  id: string;
  lon: number;
  lat: number;
  depthKm: number;
  mag: number;
  place: string;
  time: number;
}

let cachedQuakes: QuakeRecord[] = [];

/** Return cached earthquake data for new SSE clients. */
export function getCachedQuakes(): QuakeRecord[] {
  return cachedQuakes;
}

async function poll(): Promise<void> {
  try {
    const res = await fetch(USGS_URL);
    if (!res.ok) {
      console.warn(`[usgs] HTTP ${res.status}`);
      return;
    }
    const json = (await res.json()) as {
      features: Array<{
        id: string;
        geometry: { coordinates: [number, number, number] };
        properties: { mag: number; place: string; time: number };
      }>;
    };
    const earthquakes = json.features.map((f) => ({
      id: f.id,
      lon: f.geometry.coordinates[0],
      lat: f.geometry.coordinates[1],
      depthKm: f.geometry.coordinates[2],
      mag: f.properties.mag,
      place: f.properties.place,
      time: f.properties.time,
    }));
    cachedQuakes = earthquakes;
    console.log(`[usgs] ${earthquakes.length} earthquakes (M2.5+ today)`);
    broadcast("earthquakes", { timestamp: Date.now(), earthquakes });
  } catch (err) {
    console.warn("[usgs] poll error:", (err as Error).message);
  }
}

export function startUsgsFeed(): void {
  if (timer) return;
  console.log("[usgs] starting feed, polling every 60s");
  poll();
  timer = setInterval(poll, POLL_INTERVAL_MS);
}

export function stopUsgsFeed(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
