import type { EntityPosition } from "../types/entities";

interface RawVbd {
  id: string;
  lat: number;
  lon: number;
  radiance: number;
  date: string;
}

self.onmessage = (e: MessageEvent<{ type: "parse"; vbd: RawVbd[] }>) => {
  const positions: EntityPosition[] = e.data.vbd.map((v) => ({
    id: v.id,
    lat: v.lat,
    lon: v.lon,
    alt: 0,
    timestamp: Date.now(),
    layerId: "vbd" as const,
    classification: "observed" as const,
    label: `Vessel (radiance: ${v.radiance.toFixed(1)})`,
  }));

  self.postMessage({ type: "positions", positions });
};
