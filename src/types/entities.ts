export interface Provenance {
  source: string;
  sourceType: string;
  collectionTime: string;
  processingTime: string;
  agent: string;
}

export interface Confidence {
  level: "Low" | "Medium" | "High";
  score: number; // 0–100
}

export interface Prediction {
  modelId: string;
  modelVersion: string;
  horizon: string;
  expiresAt: string;
  uncertaintyRadius: number;
}

export interface TrackingEntity {
  id: string;
  dataClassification: "observed" | "predicted" | "fused";
  provenance: Provenance;
  confidence: Confidence;
  prediction?: Prediction;
}

/** Lightweight position record for rendering — updated at high frequency. */
export interface EntityPosition {
  id: string;
  lat: number; // degrees
  lon: number; // degrees
  alt: number; // meters
  heading?: number; // degrees clockwise from north
  speed?: number; // m/s
  verticalRate?: number; // m/s (positive = climbing)
  timestamp: number; // epoch ms
  layerId: LayerId;
  classification: EntityClassification;
  label?: string; // callsign, satellite name, etc.
}

export type EntityClassification = "observed" | "predicted" | "fused" | "anomaly";

export type LayerId =
  | "aircraft"
  | "satellites"
  | "nightlights"
  | "earthquakes"
  | "fires"
  | "maritime"
  | "events"
  | "jamming"
  | "outages"
  | "airspace"
  | "financial"
  | "vbd";
