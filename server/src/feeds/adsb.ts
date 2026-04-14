import { broadcast } from "../lib/feedManager.js";
import { normalizeAircraft } from "../lib/normalize.js";
import { computeJammingZones } from "./jamming.js";

const ADSB_URL = "https://api.adsb.lol/v2/mil";
const POLL_INTERVAL_MS = 5_000;

let timer: ReturnType<typeof setInterval> | null = null;

async function poll(): Promise<void> {
  try {
    const res = await fetch(ADSB_URL);
    if (!res.ok) {
      console.warn(`[adsb] HTTP ${res.status} from ADSB.lol`);
      return;
    }
    const json = (await res.json()) as { ac?: unknown[] };
    const aircraft = normalizeAircraft((json.ac ?? []) as Parameters<typeof normalizeAircraft>[0]);
    console.log(`[adsb] ${aircraft.length} aircraft`);
    broadcast("aircraft", { timestamp: Date.now(), aircraft });

    // Compute GPS jamming zones from NIC/NACp data
    computeJammingZones(aircraft);
  } catch (err) {
    console.warn("[adsb] poll error:", (err as Error).message);
  }
}

export function startAdsbFeed(): void {
  if (timer) return;
  console.log("[adsb] starting feed, polling every 5s");
  poll(); // immediate first fetch
  timer = setInterval(poll, POLL_INTERVAL_MS);
}

export function stopAdsbFeed(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
