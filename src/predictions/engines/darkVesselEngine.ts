import type { EntityPosition } from "../../types/entities";
import type { PredictionEngine, PredictionResult } from "../engine";

const ENGINE_ID = "dark-vessel-v1";

/** 5 minutes in ms — minimum gap to flag as "dark" */
const DARK_GAP_MS = 300_000;

/** 30 minutes in ms — prune tracking entries older than this */
const PRUNE_AGE_MS = 1_800_000;

interface TrackingEntry {
  lastSeenAt: number; // Date.now() when we last observed this vessel
  lastLat: number;
  lastLon: number;
  lastHeading: number;
  lastSpeed: number;
}

/** Internal tracking map — persists across predict() calls */
const tracking = new Map<string, TrackingEntry>();

/**
 * Maritime Dark Vessel Detector.
 * Flags vessels with AIS transmission gaps >5 min and generates ghost tracks
 * from last known position to current position.
 */
export const darkVesselEngine: PredictionEngine = {
  id: ENGINE_ID,
  name: "Maritime Dark Vessel Detector",
  description:
    "Flags vessels with AIS transmission gaps >5 min and generates ghost tracks",
  version: "1.0.0",
  targetLayers: ["maritime"],

  predict(observed: EntityPosition[]): PredictionResult[] {
    const results: PredictionResult[] = [];
    const now = Date.now();

    for (const pos of observed) {
      const prev = tracking.get(pos.id);

      if (prev) {
        const gap = now - prev.lastSeenAt;

        if (gap > DARK_GAP_MS && prev.lastSpeed > 1) {
          // Vessel went dark and reappeared — generate ghost track at midpoint
          const gapMinutes = Math.round(gap / 60_000);
          const midLat = (prev.lastLat + pos.lat) / 2;
          const midLon = (prev.lastLon + pos.lon) / 2;

          results.push({
            position: {
              id: `ghost:${pos.id}`,
              lat: midLat,
              lon: midLon,
              alt: 0,
              heading: pos.heading,
              speed: pos.speed,
              timestamp: now - gap / 2, // approximate midpoint time
              layerId: "maritime",
              classification: "predicted",
              label: `${pos.label ?? pos.id} (dark gap ${gapMinutes}m)`,
            },
            confidence: 0.3,
            engineId: ENGINE_ID,
            horizonMs: DARK_GAP_MS,
          });
        }
      }

      // Update tracking with current observation
      tracking.set(pos.id, {
        lastSeenAt: now,
        lastLat: pos.lat,
        lastLon: pos.lon,
        lastHeading: pos.heading ?? 0,
        lastSpeed: pos.speed ?? 0,
      });
    }

    // Prune stale tracking entries (vessel disconnected permanently)
    for (const [id, entry] of tracking) {
      if (now - entry.lastSeenAt > PRUNE_AGE_MS) {
        tracking.delete(id);
      }
    }

    return results;
  },
};
