import type { EntityPosition } from "../types/entities";
import type { AdsbWorkerIn, AdsbWorkerOut } from "./workerProtocol";

interface RawAircraft {
  id: string;
  lat: number;
  lon: number;
  alt: number;
  heading?: number;
  speed?: number;
  verticalRate?: number;
  label?: string;
}

self.onmessage = (e: MessageEvent<AdsbWorkerIn>) => {
  const { aircraft } = e.data;
  const positions: EntityPosition[] = [];

  for (const ac of aircraft as RawAircraft[]) {
    if (ac.lat == null || ac.lon == null) continue;
    positions.push({
      id: `aircraft:${ac.id}`,
      lat: ac.lat,
      lon: ac.lon,
      alt: ac.alt ?? 0,
      heading: ac.heading,
      speed: ac.speed,
      verticalRate: ac.verticalRate,
      timestamp: Date.now(),
      layerId: "aircraft",
      classification: "observed",
      label: ac.label,
    });
  }

  const msg: AdsbWorkerOut = { type: "positions", positions };
  self.postMessage(msg);
};
