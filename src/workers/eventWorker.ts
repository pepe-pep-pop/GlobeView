import type { EntityPosition } from "../types/entities";

interface RawEvent {
  id: string;
  lat: number;
  lon: number;
  name: string;
}

self.onmessage = (e: MessageEvent<{ type: "parse"; events: RawEvent[] }>) => {
  const positions: EntityPosition[] = e.data.events.map((ev) => ({
    id: ev.id,
    lat: ev.lat,
    lon: ev.lon,
    alt: 0,
    timestamp: Date.now(),
    layerId: "events" as const,
    classification: "observed" as const,
    label: ev.name,
  }));

  self.postMessage({ type: "positions", positions });
};
