import type { EntityPosition } from "../types/entities";

interface RawTfr {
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

interface AirspaceWorkerIn {
  type: "parse";
  tfrs: RawTfr[];
}

interface AirspaceWorkerOut {
  type: "positions";
  positions: EntityPosition[];
}

self.onmessage = (e: MessageEvent<AirspaceWorkerIn>) => {
  const { tfrs } = e.data;
  const positions: EntityPosition[] = [];

  for (const t of tfrs) {
    if (t.lat == null || t.lon == null) continue;

    const altInfo =
      t.lowAlt != null && t.highAlt != null
        ? ` ${t.lowAlt}-${t.highAlt}ft`
        : "";
    const label = `${t.description}${altInfo}`;

    positions.push({
      id: t.id,
      lat: t.lat,
      lon: t.lon,
      alt: 0,
      timestamp: Date.now(),
      layerId: "airspace",
      classification: "observed",
      label,
    });
  }

  const msg: AirspaceWorkerOut = { type: "positions", positions };
  self.postMessage(msg);
};
