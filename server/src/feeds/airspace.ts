import { broadcast } from "../lib/feedManager.js";

const POLL_INTERVAL_MS = 10 * 60_000; // 10 minutes

// Primary: FAA ArcGIS TFR service — use resultRecordCount to limit and
// explicitly list outFields to avoid 400 errors from over-broad queries.
const TFR_PRIMARY =
  "https://services6.arcgis.com/ssFJjBXIUyZDrSYZ/arcgis/rest/services/" +
  "National_Defense_Airspace_TFR_Areas/FeatureServer/0/query";

// Fallback: FAA NOTAM TFR GeoJSON (alternate ArcGIS service)
const TFR_FALLBACK =
  "https://services6.arcgis.com/ssFJjBXIUyZDrSYZ/arcgis/rest/services/" +
  "Temporary_Flight_Restrictions_TFR/FeatureServer/0/query";

let timer: ReturnType<typeof setInterval> | null = null;
let hasWarned = false;
let cachedTfrs: TfrEntity[] = [];

/** Return cached TFR data for new SSE clients. */
export function getCachedTfrs(): TfrEntity[] {
  return cachedTfrs;
}

interface GeoJSONFeature {
  type: string;
  properties: Record<string, unknown>;
  geometry: {
    type: string;
    coordinates: unknown;
  };
}

interface GeoJSONResponse {
  type: string;
  features?: GeoJSONFeature[];
  error?: { code: number; message: string };
}

interface TfrEntity {
  id: string;
  lat: number;
  lon: number;
  type: string;
  description: string;
  lowAlt: number | null;
  highAlt: number | null;
  effectiveDate: string | null;
  expireDate: string | null;
}

/** Compute centroid from GeoJSON geometry coordinates. */
function computeCentroid(geometry: GeoJSONFeature["geometry"]): [number, number] | null {
  const { type, coordinates } = geometry;
  if (!coordinates) return null;

  if (type === "Point") {
    const [lon, lat] = coordinates as [number, number];
    return [lat, lon];
  }

  // Collect all coordinate pairs from any geometry type
  const points: Array<[number, number]> = [];

  function extractPoints(coords: unknown): void {
    if (!Array.isArray(coords)) return;
    if (coords.length >= 2 && typeof coords[0] === "number" && typeof coords[1] === "number") {
      points.push([coords[0] as number, coords[1] as number]);
      return;
    }
    for (const c of coords) extractPoints(c);
  }

  extractPoints(coordinates);

  if (points.length === 0) return null;

  let sumLon = 0;
  let sumLat = 0;
  for (const [lon, lat] of points) {
    sumLon += lon;
    sumLat += lat;
  }
  return [sumLat / points.length, sumLon / points.length];
}

/** Build a safe ArcGIS query URL with minimal params to avoid 400 errors. */
function buildQueryUrl(base: string): string {
  const params = new URLSearchParams({
    where: "1=1",
    outFields: "*",
    f: "geojson",
    resultRecordCount: "500",
  });
  return `${base}?${params.toString()}`;
}

function parseFeatures(features: GeoJSONFeature[]): TfrEntity[] {
  const tfrs: TfrEntity[] = [];
  for (const feature of features) {
    const props = feature.properties ?? {};
    const centroid = computeCentroid(feature.geometry);
    if (!centroid) continue;

    const notamId = String(props.OBJECTID ?? props.GLOBAL_ID ?? props.FID ?? tfrs.length);
    const tfrType = String(props.TYPE_CODE ?? props.LOCAL_TYPE ?? props.TYPE ?? props.type ?? "TFR");
    const description = String(
      props.NAME ?? props.DESCRIPTION ?? props.Description ?? props.description ?? tfrType,
    );

    tfrs.push({
      id: `tfr:${notamId}`,
      lat: centroid[0],
      lon: centroid[1],
      type: tfrType,
      description,
      lowAlt: typeof props.LOWALT === "number" ? props.LOWALT : null,
      highAlt: typeof props.HIGHALT === "number" ? props.HIGHALT : null,
      effectiveDate: typeof props.EFFECTIVE === "string" ? props.EFFECTIVE : null,
      expireDate: typeof props.EXPIRE === "string" ? props.EXPIRE : null,
    });
  }
  return tfrs;
}

/** Try fetching from the given ArcGIS service, return null on failure. */
async function tryFetch(baseUrl: string, label: string): Promise<TfrEntity[] | null> {
  const url = buildQueryUrl(baseUrl);
  const res = await fetch(url);
  if (!res.ok) {
    console.warn(`[airspace] HTTP ${res.status} from ${label}`);
    return null;
  }

  const json = (await res.json()) as GeoJSONResponse;

  // ArcGIS sometimes returns 200 with an error object inside the JSON
  if (json.error) {
    console.warn(`[airspace] ArcGIS error from ${label}: ${json.error.message}`);
    return null;
  }

  const features = json.features ?? [];
  return parseFeatures(features);
}

async function poll(): Promise<void> {
  try {
    // Try primary service first
    let tfrs = await tryFetch(TFR_PRIMARY, "primary TFR service");

    // Fallback to alternate service
    if (tfrs === null) {
      console.log("[airspace] primary failed, trying fallback service...");
      tfrs = await tryFetch(TFR_FALLBACK, "fallback TFR service");
    }

    if (tfrs === null) {
      if (!hasWarned) {
        console.warn("[airspace] all TFR endpoints failed, will retry silently");
        hasWarned = true;
      }
      return;
    }

    cachedTfrs = tfrs;
    console.log(`[airspace] ${tfrs.length} active TFRs`);
    broadcast("airspace", { timestamp: Date.now(), tfrs });
    hasWarned = false;
  } catch (err) {
    if (!hasWarned) {
      console.warn("[airspace] FAA TFR endpoint unreachable, will retry silently:", (err as Error).message);
      hasWarned = true;
    }
  }
}

export function startAirspaceFeed(): void {
  if (timer) return;
  console.log("[airspace] starting feed, polling every 10 min");
  poll(); // immediate first fetch
  timer = setInterval(poll, POLL_INTERVAL_MS);
}

export function stopAirspaceFeed(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
