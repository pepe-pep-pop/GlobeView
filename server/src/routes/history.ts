import type { FastifyInstance } from "fastify";

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidDate(dateStr: string): boolean {
  if (!DATE_RE.test(dateStr)) return false;
  const d = new Date(dateStr + "T00:00:00Z");
  if (isNaN(d.getTime())) return false;
  // Must not be in the future
  const tomorrow = new Date();
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  tomorrow.setUTCHours(0, 0, 0, 0);
  return d.getTime() < tomorrow.getTime();
}

function nextDay(dateStr: string): string {
  const d = new Date(dateStr + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + 1);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// ---------------------------------------------------------------------------
// Earthquake history
// ---------------------------------------------------------------------------

interface QuakeRecord {
  id: string;
  lon: number;
  lat: number;
  depthKm: number;
  mag: number;
  place: string;
  time: number;
}

async function fetchHistoricalEarthquakes(date: string): Promise<QuakeRecord[]> {
  const endDate = nextDay(date);
  const url = `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&starttime=${date}&endtime=${endDate}&minmagnitude=2.5`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`USGS HTTP ${res.status}`);
  const json = (await res.json()) as {
    features: Array<{
      id: string;
      geometry: { coordinates: [number, number, number] };
      properties: { mag: number; place: string; time: number };
    }>;
  };
  return json.features.map((f) => ({
    id: f.id,
    lon: f.geometry.coordinates[0],
    lat: f.geometry.coordinates[1],
    depthKm: f.geometry.coordinates[2],
    mag: f.properties.mag,
    place: f.properties.place,
    time: f.properties.time,
  }));
}

// ---------------------------------------------------------------------------
// Fire history
// ---------------------------------------------------------------------------

interface FireRecord {
  id: string;
  lat: number;
  lon: number;
  brightness: number;
  confidence: string;
  acqDate: string;
  acqTime: string;
}

function parseFirmsCsv(csv: string): FireRecord[] {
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

async function fetchHistoricalFires(date: string): Promise<FireRecord[]> {
  const key = process.env.FIRMS_MAP_KEY;
  if (!key) throw new Error("FIRMS_MAP_KEY not configured");
  const url = `https://firms.modaps.eosdis.nasa.gov/api/area/csv/${key}/VIIRS_SNPP_NRT/world/1/${date}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`FIRMS HTTP ${res.status}`);
  const csv = await res.text();
  return parseFirmsCsv(csv).slice(0, 5000);
}

// ---------------------------------------------------------------------------
// Event history (EONET)
// ---------------------------------------------------------------------------

interface EventRecord {
  id: string;
  lon: number;
  lat: number;
  name: string;
  category: string;
  magnitude: number | null;
  magnitudeUnit: string | null;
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

async function fetchHistoricalEvents(date: string): Promise<EventRecord[]> {
  const endDate = nextDay(date);
  const url = `https://eonet.gsfc.nasa.gov/api/v3/events?start=${date}&end=${endDate}&limit=200`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`EONET HTTP ${res.status}`);
  const json = (await res.json()) as { events?: EonetEvent[] };
  const raw = json.events ?? [];
  return raw
    .filter((e) => e.geometry.length > 0)
    .map((e) => {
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
}

// ---------------------------------------------------------------------------
// Fastify plugin
// ---------------------------------------------------------------------------

export async function historyRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/history/earthquakes", async (request, reply) => {
    const { date } = request.query as { date?: string };
    if (!date || !isValidDate(date)) {
      return reply.status(400).send({ error: "Invalid or missing date parameter (YYYY-MM-DD, not in the future)" });
    }
    try {
      const earthquakes = await fetchHistoricalEarthquakes(date);
      console.log(`[history] ${earthquakes.length} earthquakes for ${date}`);
      return { earthquakes };
    } catch (err) {
      console.error("[history] earthquake fetch error:", (err as Error).message);
      return reply.status(500).send({ error: (err as Error).message });
    }
  });

  app.get("/api/history/fires", async (request, reply) => {
    const { date } = request.query as { date?: string };
    if (!date || !isValidDate(date)) {
      return reply.status(400).send({ error: "Invalid or missing date parameter (YYYY-MM-DD, not in the future)" });
    }
    try {
      const fires = await fetchHistoricalFires(date);
      console.log(`[history] ${fires.length} fires for ${date}`);
      return { fires };
    } catch (err) {
      console.error("[history] fire fetch error:", (err as Error).message);
      return reply.status(500).send({ error: (err as Error).message });
    }
  });

  app.get("/api/history/events", async (request, reply) => {
    const { date } = request.query as { date?: string };
    if (!date || !isValidDate(date)) {
      return reply.status(400).send({ error: "Invalid or missing date parameter (YYYY-MM-DD, not in the future)" });
    }
    try {
      const events = await fetchHistoricalEvents(date);
      console.log(`[history] ${events.length} events for ${date}`);
      return { events };
    } catch (err) {
      console.error("[history] event fetch error:", (err as Error).message);
      return reply.status(500).send({ error: (err as Error).message });
    }
  });
}
