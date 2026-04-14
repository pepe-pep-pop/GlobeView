import type { EntityPosition } from "../types/entities";

// --- ADSB Worker ---

export interface AdsbWorkerIn {
  type: "parse";
  aircraft: unknown[];
}

export interface AdsbWorkerOut {
  type: "positions";
  positions: EntityPosition[];
}

// --- Satellite Worker ---

export type SatWorkerIn =
  | { type: "load-omm"; omm: unknown[] }
  | { type: "propagate"; timestampMs: number };

export interface SatWorkerOut {
  type: "positions";
  positions: EntityPosition[];
}
