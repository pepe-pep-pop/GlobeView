import type { EntityPosition } from "../types/entities";

interface RawEarthquake {
  id: string;
  lat: number;
  lon: number;
  depthKm: number;
  mag: number;
  place: string;
  time: number;
}

self.onmessage = (e: MessageEvent<{ type: "parse"; earthquakes: RawEarthquake[] }>) => {
  const positions: EntityPosition[] = e.data.earthquakes.map((eq) => ({
    id: `eq:${eq.id}`,
    lat: eq.lat,
    lon: eq.lon,
    alt: 0, // render on surface
    timestamp: eq.time,
    layerId: "earthquakes" as const,
    classification: "observed" as const,
    label: `M${eq.mag} — ${eq.place}`,
  }));

  self.postMessage({ type: "positions", positions });
};
