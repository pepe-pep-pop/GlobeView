import type { EntityPosition } from "../types/entities";

interface RawOutage {
  id: string;
  countryCode: string;
  countryName: string;
  lat: number;
  lon: number;
  signalLevel: number;
  datasource: string;
}

interface OutageWorkerIn {
  type: "parse";
  outages: RawOutage[];
}

interface OutageWorkerOut {
  type: "positions";
  positions: EntityPosition[];
}

self.onmessage = (e: MessageEvent<OutageWorkerIn>) => {
  const { outages } = e.data;
  const positions: EntityPosition[] = [];

  for (const o of outages) {
    if (o.lat == null || o.lon == null) continue;
    const pct = Math.round(o.signalLevel * 100);
    positions.push({
      id: o.id,
      lat: o.lat,
      lon: o.lon,
      alt: 0,
      timestamp: Date.now(),
      layerId: "outages",
      classification: "observed",
      label: `${o.countryName} (${pct}% signal)`,
    });
  }

  const msg: OutageWorkerOut = { type: "positions", positions };
  self.postMessage(msg);
};
