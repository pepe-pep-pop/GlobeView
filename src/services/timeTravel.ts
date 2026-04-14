import {
  JulianDate,
  UrlTemplateImageryProvider,
  type Viewer,
  type ImageryLayer,
} from "cesium";
import { useUiStore } from "../stores/uiStore";
import { entityStore } from "../stores/entityStore";
import { startSSE, stopSSE } from "./sseClient";
import type { EntityPosition } from "../types/entities";

/**
 * Time-travel service for GlobeView.
 *
 * Two modes of historical imagery switching:
 *
 * 1. **Clock-driven** — when the CesiumJS clock is dragged >24 h into the
 *    past, the base imagery swaps to daily MODIS automatically.
 *
 * 2. **User-driven** — `enterHistoricalMode(date)` pauses live SSE, fetches
 *    historical earthquake/fire/event data, populates the entity store, and
 *    switches imagery.  `exitHistoricalMode()` reverses this.
 */

const HISTORICAL_THRESHOLD_MS = 24 * 60 * 60 * 1000;

/** The date string (YYYY-MM-DD) currently applied to imagery, or null. */
let activeDate: string | null = null;

/** Reference to the historical MODIS base layer we added. */
let modisLayer: ImageryLayer | null = null;

/** Reference to the historical night-lights layer we added. */
let historicalNightLayer: ImageryLayer | null = null;

/** Whether the user explicitly entered historical mode (not clock-driven). */
let userHistoricalMode = false;

// ---------------------------------------------------------------------------
// History-capable layers
// ---------------------------------------------------------------------------

export const HISTORY_LAYERS = new Set(["earthquakes", "fires", "events"]);

// ---------------------------------------------------------------------------
// Provider factories
// ---------------------------------------------------------------------------

function createModisProvider(date: string): UrlTemplateImageryProvider {
  return new UrlTemplateImageryProvider({
    url: `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_CorrectedReflectance_TrueColor/default/${date}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`,
    maximumLevel: 9,
    credit: "NASA GIBS / MODIS Terra Corrected Reflectance",
  });
}

function createHistoricalNightProvider(date: string): UrlTemplateImageryProvider {
  return new UrlTemplateImageryProvider({
    url: `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_SNPP_DayNightBand_AtSensor_M15/default/${date}/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png`,
    maximumLevel: 8,
    credit: "NASA GIBS / VIIRS Day Night Band",
  });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function toDateString(jsDate: Date): string {
  const y = jsDate.getUTCFullYear();
  const m = String(jsDate.getUTCMonth() + 1).padStart(2, "0");
  const d = String(jsDate.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function findOriginalNightLayer(viewer: Viewer): ImageryLayer | null {
  const layers = viewer.imageryLayers;
  for (let i = 0; i < layers.length; i++) {
    const layer = layers.get(i);
    if (layer === historicalNightLayer || layer === modisLayer) continue;
    const provider = layer.imageryProvider;
    if (
      provider instanceof UrlTemplateImageryProvider &&
      (provider as { _url?: string })._url?.includes("DayNightBand")
    ) {
      return layer;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Imagery swap internals
// ---------------------------------------------------------------------------

/** Cached viewer reference set by Globe.tsx via setTimeTravelViewer(). */
let cachedViewer: Viewer | null = null;

export function setTimeTravelViewer(viewer: Viewer | null): void {
  cachedViewer = viewer;
}

function activateHistoricalImagery(viewer: Viewer, dateStr: string): void {
  const layers = viewer.imageryLayers;
  const nightlightsEnabled = useUiStore.getState().layers.nightlights;

  if (modisLayer) {
    layers.remove(modisLayer, true);
    modisLayer = null;
  }

  if (activeDate === null && layers.length > 0) {
    layers.get(0).show = false;
  }

  const modisProvider = createModisProvider(dateStr);
  modisLayer = layers.addImageryProvider(modisProvider, 0);

  if (layers.length > 1) {
    const blueMarble = layers.get(1);
    if (blueMarble !== modisLayer) blueMarble.show = false;
  }

  const origNight = findOriginalNightLayer(viewer);
  if (origNight) origNight.show = false;

  if (historicalNightLayer) {
    layers.remove(historicalNightLayer, true);
    historicalNightLayer = null;
  }

  if (nightlightsEnabled) {
    const nightProvider = createHistoricalNightProvider(dateStr);
    historicalNightLayer = layers.addImageryProvider(nightProvider);
    historicalNightLayer.alpha = 0.8;
  }

  activeDate = dateStr;
  viewer.scene.requestRender();
}

function deactivateHistoricalImagery(viewer: Viewer): void {
  const layers = viewer.imageryLayers;

  if (modisLayer) {
    layers.remove(modisLayer, true);
    modisLayer = null;
  }

  if (layers.length > 0) {
    layers.get(0).show = true;
  }

  if (historicalNightLayer) {
    layers.remove(historicalNightLayer, true);
    historicalNightLayer = null;
  }

  const origNight = findOriginalNightLayer(viewer);
  if (origNight) {
    origNight.show = useUiStore.getState().layers.nightlights;
  }

  activeDate = null;
  viewer.scene.requestRender();
}

// ---------------------------------------------------------------------------
// Clock-tick handler (called from Globe.tsx onTick)
// ---------------------------------------------------------------------------

export function onClockTick(viewer: Viewer, julianDate: JulianDate): void {
  // Don't let clock-driven swaps interfere with user-driven historical mode
  if (userHistoricalMode) return;

  const jsDate = JulianDate.toDate(julianDate);
  const nowMs = Date.now();
  const clockMs = jsDate.getTime();
  const diffMs = nowMs - clockMs;

  if (diffMs > HISTORICAL_THRESHOLD_MS) {
    const dateStr = toDateString(jsDate);
    if (dateStr === activeDate) return;
    activateHistoricalImagery(viewer, dateStr);
    useUiStore.getState().setHistoricalDate(dateStr);
  } else {
    if (activeDate !== null) {
      deactivateHistoricalImagery(viewer);
      useUiStore.getState().setHistoricalDate(null);
    }
  }
}

// ---------------------------------------------------------------------------
// User-driven historical mode (TimeControlBar)
// ---------------------------------------------------------------------------

interface RawEarthquake {
  id: string;
  lat: number;
  lon: number;
  depthKm: number;
  mag: number;
  place: string;
  time: number;
}

interface RawFire {
  id: string;
  lat: number;
  lon: number;
  brightness: number;
  confidence: string;
  acqDate: string;
  acqTime: string;
}

interface RawEvent {
  id: string;
  lat: number;
  lon: number;
  name: string;
  category: string;
  magnitude: number | null;
  magnitudeUnit: string | null;
}

function parseEarthquakes(quakes: RawEarthquake[]): EntityPosition[] {
  return quakes.map((eq) => ({
    id: `eq:${eq.id}`,
    lat: eq.lat,
    lon: eq.lon,
    alt: 0,
    timestamp: eq.time,
    layerId: "earthquakes" as const,
    classification: "observed" as const,
    label: `M${eq.mag} — ${eq.place}`,
  }));
}

function parseFires(fires: RawFire[]): EntityPosition[] {
  return fires.map((f) => ({
    id: f.id,
    lat: f.lat,
    lon: f.lon,
    alt: 0,
    timestamp: Date.now(),
    layerId: "fires" as const,
    classification: "observed" as const,
    label: `Fire (${f.confidence})`,
  }));
}

function parseEvents(events: RawEvent[]): EntityPosition[] {
  return events.map((ev) => ({
    id: ev.id,
    lat: ev.lat,
    lon: ev.lon,
    alt: 0,
    timestamp: Date.now(),
    layerId: "events" as const,
    classification: "observed" as const,
    label: ev.name,
  }));
}

export async function enterHistoricalMode(date: string): Promise<void> {
  // 1. Stop live SSE
  stopSSE();

  // 2. Clear store
  entityStore.getState().clear();

  // 3. Fetch historical data in parallel
  const [eqRes, fireRes, eventRes] = await Promise.allSettled([
    fetch(`/api/history/earthquakes?date=${date}`).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json() as Promise<{ earthquakes: RawEarthquake[] }>;
    }),
    fetch(`/api/history/fires?date=${date}`).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json() as Promise<{ fires: RawFire[] }>;
    }),
    fetch(`/api/history/events?date=${date}`).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json() as Promise<{ events: RawEvent[] }>;
    }),
  ]);

  // 4. Parse and populate store
  const positions: EntityPosition[] = [];

  if (eqRes.status === "fulfilled") {
    positions.push(...parseEarthquakes(eqRes.value.earthquakes));
  } else {
    console.warn("[timeTravel] earthquake fetch failed:", eqRes.reason);
  }

  if (fireRes.status === "fulfilled") {
    positions.push(...parseFires(fireRes.value.fires));
  } else {
    console.warn("[timeTravel] fire fetch failed:", fireRes.reason);
  }

  if (eventRes.status === "fulfilled") {
    positions.push(...parseEvents(eventRes.value.events));
  } else {
    console.warn("[timeTravel] event fetch failed:", eventRes.reason);
  }

  entityStore.getState().updateBatch(positions);

  // 5. Switch imagery
  userHistoricalMode = true;
  if (cachedViewer && !cachedViewer.isDestroyed()) {
    activateHistoricalImagery(cachedViewer, date);
  }

  // 6. Set UI state
  useUiStore.getState().setHistoricalDate(date);
}

export async function exitHistoricalMode(): Promise<void> {
  // 1. Clear store
  entityStore.getState().clear();

  // 2. Restore imagery
  if (cachedViewer && !cachedViewer.isDestroyed()) {
    deactivateHistoricalImagery(cachedViewer);
  }
  userHistoricalMode = false;

  // 3. Clear UI state
  useUiStore.getState().setHistoricalDate(null);

  // 4. Reconnect live SSE
  startSSE();
}

export function isHistoricalMode(): boolean {
  return userHistoricalMode;
}
