import {
  json2satrec,
  propagate,
  gstime,
  eciToGeodetic,
  degreesLong,
  degreesLat,
} from "satellite.js";
import type { EntityPosition } from "../types/entities";
import type { SatWorkerIn, SatWorkerOut } from "./workerProtocol";

type SatRec = ReturnType<typeof json2satrec>;

interface StoredSat {
  name: string;
  noradId: number;
  satrec: SatRec;
}

let satellites: StoredSat[] = [];

function loadOmm(ommData: unknown[]): void {
  satellites = [];
  let errors = 0;

  for (const raw of ommData as Record<string, unknown>[]) {
    try {
      const satrec = json2satrec(raw);
      if (satrec.error === 0) {
        satellites.push({
          name: raw.OBJECT_NAME as string,
          noradId: raw.NORAD_CAT_ID as number,
          satrec,
        });
      } else {
        errors++;
      }
    } catch {
      errors++;
    }
  }

  console.log(
    `[satWorker] loaded ${satellites.length} satellites (${errors} failed)`,
  );
}

function propagateAll(timestampMs: number): EntityPosition[] {
  const date = new Date(timestampMs);
  const gmst = gstime(date);
  const positions: EntityPosition[] = [];

  for (const sat of satellites) {
    try {
      const result = propagate(sat.satrec, date);
      if (typeof result.position === "boolean" || !result.position) continue;

      const geodetic = eciToGeodetic(result.position, gmst);
      const lat = degreesLat(geodetic.latitude);
      const lon = degreesLong(geodetic.longitude);
      const alt = geodetic.height * 1000; // km → m

      positions.push({
        id: `sat:${sat.noradId}`,
        lat,
        lon,
        alt,
        timestamp: timestampMs,
        layerId: "satellites",
        classification: "observed",
        label: sat.name,
      });
    } catch {
      // skip propagation failures
    }
  }

  return positions;
}

self.onmessage = (e: MessageEvent<SatWorkerIn>) => {
  const msg = e.data;

  if (msg.type === "load-omm") {
    loadOmm(msg.omm);
    const positions = propagateAll(Date.now());
    const out: SatWorkerOut = { type: "positions", positions };
    self.postMessage(out);
  } else if (msg.type === "propagate") {
    const positions = propagateAll(msg.timestampMs);
    const out: SatWorkerOut = { type: "positions", positions };
    self.postMessage(out);
  }
};
