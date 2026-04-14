import type { EntityPosition } from "../types/entities";

interface RawVessel {
  mmsi: number;
  lat: number;
  lon: number;
  sog: number;
  cog: number;
  name?: string;
}

self.onmessage = (e: MessageEvent<{ type: "parse"; vessels: RawVessel[] }>) => {
  const positions: EntityPosition[] = e.data.vessels
    .filter((v) => v.lat != null && v.lon != null)
    .map((v) => ({
      id: `ship:${v.mmsi}`,
      lat: v.lat,
      lon: v.lon,
      alt: 0,
      heading: v.cog,
      speed: v.sog * 0.514444, // knots → m/s
      timestamp: Date.now(),
      layerId: "maritime" as const,
      classification: "observed" as const,
      label: v.name || `MMSI ${v.mmsi}`,
    }));

  self.postMessage({ type: "positions", positions });
};
