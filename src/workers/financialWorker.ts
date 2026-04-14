import type { EntityPosition } from "../types/entities";

interface RawGdp {
  id: string;
  countryCode: string;
  countryName: string;
  lat: number;
  lon: number;
  gdp: number;
  gdpFormatted: string;
  year: string;
}

interface FinancialWorkerIn {
  type: "parse";
  financial: RawGdp[];
}

interface FinancialWorkerOut {
  type: "positions";
  positions: EntityPosition[];
}

self.onmessage = (e: MessageEvent<FinancialWorkerIn>) => {
  const { financial } = e.data;
  const positions: EntityPosition[] = [];

  for (const f of financial) {
    if (f.lat == null || f.lon == null) continue;
    positions.push({
      id: f.id,
      lat: f.lat,
      lon: f.lon,
      alt: 0,
      timestamp: Date.now(),
      layerId: "financial",
      classification: "observed",
      label: `${f.countryName}: ${f.gdpFormatted}`,
    });
  }

  const msg: FinancialWorkerOut = { type: "positions", positions };
  self.postMessage(msg);
};
