import type { EntityPosition } from "../types/entities";

interface RawFire {
  id: string;
  lat: number;
  lon: number;
  brightness: number;
  confidence: string;
  acqDate: string;
  acqTime: string;
}

self.onmessage = (e: MessageEvent<{ type: "parse"; fires: RawFire[] }>) => {
  const positions: EntityPosition[] = e.data.fires.map((f) => ({
    id: f.id,
    lat: f.lat,
    lon: f.lon,
    alt: 0,
    timestamp: Date.now(),
    layerId: "fires" as const,
    classification: "observed" as const,
    label: `Fire (${f.confidence})`,
  }));

  self.postMessage({ type: "positions", positions });
};
