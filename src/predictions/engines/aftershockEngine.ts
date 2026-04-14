import type { EntityPosition } from "../../types/entities";
import type { PredictionEngine, PredictionResult } from "../engine";

const ENGINE_ID = "aftershock-v1";

/** Minimum magnitude to generate aftershock predictions */
const MIN_MAGNITUDE = 5.0;

/** Omori's law parameters */
const OMORI_C = 0.05; // days
const OMORI_P = 1.1;

/** Milliseconds per day */
const MS_PER_DAY = 86_400_000;

/**
 * Parse earthquake magnitude from the label.
 * Expected format: "M5.2 — Place name" (from earthquakeWorker.ts).
 */
function parseMagnitude(label: string | undefined): number | null {
  if (!label) return null;
  const match = label.match(/^M([\d.]+)/);
  return match ? parseFloat(match[1]) : null;
}

/**
 * Integrate Omori's law R(t) = K / (c + t)^p from t0 to t1.
 * Integral: K / (1-p) * [(c+t1)^(1-p) - (c+t0)^(1-p)]
 */
function integrateOmori(
  K: number,
  t0Days: number,
  t1Days: number,
): number {
  const exp = 1 - OMORI_P; // negative for p > 1
  const integral =
    (K / exp) *
    (Math.pow(OMORI_C + t1Days, exp) - Math.pow(OMORI_C + t0Days, exp));
  return Math.max(0, integral);
}

/**
 * Earthquake Aftershock Estimator.
 * Applies simplified Omori's law to estimate aftershock rate for M5.0+ earthquakes.
 */
export const aftershockEngine: PredictionEngine = {
  id: ENGINE_ID,
  name: "Earthquake Aftershock Estimator",
  description:
    "Omori's law aftershock rate estimate for M5.0+ earthquakes",
  version: "1.0.0",
  targetLayers: ["earthquakes"],

  predict(observed: EntityPosition[]): PredictionResult[] {
    const results: PredictionResult[] = [];
    const now = Date.now();

    for (const quake of observed) {
      const mag = parseMagnitude(quake.label);
      if (mag == null || mag < MIN_MAGNITUDE) continue;

      const elapsedDays = (now - quake.timestamp) / MS_PER_DAY;
      if (elapsedDays < 0) continue; // future timestamp, skip

      // Omori K scaling: rough empirical 10^(mag - 4.0)
      const K = Math.pow(10, mag - 4.0);

      // Expected aftershocks in next 24 hours
      const expected = integrateOmori(K, elapsedDays, elapsedDays + 1);
      if (expected < 1) continue;

      results.push({
        position: {
          id: `aftershock:${quake.id}`,
          lat: quake.lat + 0.1, // offset to avoid overlapping the mainshock
          lon: quake.lon,
          alt: 0,
          timestamp: now,
          layerId: "earthquakes",
          classification: "predicted",
          label: `~${Math.round(expected)} aftershocks expected (24h)`,
        },
        confidence: 0.6,
        engineId: ENGINE_ID,
        horizonMs: MS_PER_DAY,
        uncertaintyRadius: 50_000,
      });
    }

    return results;
  },
};
