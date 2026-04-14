import type { EntityPosition } from "../types/entities";

interface RawZone {
  id: string;
  lat: number;
  lon: number;
  count: number;
  severity: "potential" | "severe";
}

self.onmessage = (e: MessageEvent<{ type: "parse"; zones: RawZone[] }>) => {
  const positions: EntityPosition[] = e.data.zones.map((z) => ({
    id: z.id,
    lat: z.lat,
    lon: z.lon,
    alt: 0,
    timestamp: Date.now(),
    layerId: "jamming" as const,
    classification: "observed" as const,
    label: `GPS Jamming (${z.severity}, ${z.count} aircraft)`,
  }));

  self.postMessage({ type: "positions", positions });
};
