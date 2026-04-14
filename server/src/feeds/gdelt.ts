import { broadcast } from "../lib/feedManager.js";

// NASA EONET — natural events (wildfires, volcanoes, storms, etc.)
const EONET_URL =
  "https://eonet.gsfc.nasa.gov/api/v3/events?days=7&limit=200&status=open";
const POLL_INTERVAL_MS = 5 * 60_000; // 5 minutes

let timer: ReturnType<typeof setInterval> | null = null;

interface CachedEvent {
  id: string;
  lon: number;
  lat: number;
  name: string;
  category: string;
  magnitude: number | null;
  magnitudeUnit: string | null;
}

let cachedEvents: CachedEvent[] = [];

/** Return cached event data for new SSE clients. */
export function getCachedEvents(): CachedEvent[] {
  return cachedEvents;
}

interface EonetEvent {
  id: string;
  title: string;
  categories: { id: string; title: string }[];
  geometry: {
    magnitudeValue: number | null;
    magnitudeUnit: string | null;
    date: string;
    type: string;
    coordinates: [number, number];
  }[];
}

async function poll(): Promise<void> {
  try {
    const res = await fetch(EONET_URL);
    if (!res.ok) {
      console.warn(`[events] HTTP ${res.status}`);
      return;
    }
    const json = (await res.json()) as { events?: EonetEvent[] };
    const raw = json.events ?? [];
    const events = raw
      .filter((e) => e.geometry.length > 0)
      .map((e) => {
        // Use the most recent geometry entry
        const geo = e.geometry[e.geometry.length - 1];
        return {
          id: `event:${e.id}`,
          lon: geo.coordinates[0],
          lat: geo.coordinates[1],
          name: e.title,
          category: e.categories[0]?.title ?? "Unknown",
          magnitude: geo.magnitudeValue,
          magnitudeUnit: geo.magnitudeUnit,
        };
      });
    cachedEvents = events;
    console.log(`[events] ${events.length} natural events`);
    broadcast("events", { timestamp: Date.now(), events });
  } catch (err) {
    console.warn("[events] poll error:", (err as Error).message);
  }
}

export function startGdeltFeed(): void {
  if (timer) return;
  console.log("[events] starting EONET feed, polling every 5min");
  poll();
  timer = setInterval(poll, POLL_INTERVAL_MS);
}

export function stopGdeltFeed(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
