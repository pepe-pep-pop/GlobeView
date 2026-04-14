import type { EntityPosition } from "../../types/entities";
import type { PredictionEngine, PredictionResult } from "../engine";

const ENGINE_ID = "trajectory-linear";

/** Prediction horizons: seconds ahead, confidence, and uncertainty radius */
const HORIZONS: Array<{
  seconds: number;
  confidence: number;
  uncertaintyRadius: number;
}> = [
  { seconds: 30, confidence: 0.9, uncertaintyRadius: 500 },
  { seconds: 60, confidence: 0.7, uncertaintyRadius: 1500 },
  { seconds: 120, confidence: 0.4, uncertaintyRadius: 5000 },
];

/** Earth radius in meters */
const EARTH_RADIUS_M = 6_371_000;

/** Degrees to radians */
function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Radians to degrees */
function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

/**
 * Project a position forward along a great-circle path.
 * Uses the destination-point formula given start, bearing, and distance.
 */
function projectPosition(
  lat: number,
  lon: number,
  alt: number,
  headingDeg: number,
  speedMs: number,
  verticalRateMs: number,
  durationSec: number,
): { lat: number; lon: number; alt: number } {
  const distanceM = speedMs * durationSec;
  const angularDistance = distanceM / EARTH_RADIUS_M;

  const lat1 = toRad(lat);
  const lon1 = toRad(lon);
  const bearing = toRad(headingDeg);

  const sinLat1 = Math.sin(lat1);
  const cosLat1 = Math.cos(lat1);
  const sinAngDist = Math.sin(angularDistance);
  const cosAngDist = Math.cos(angularDistance);

  const lat2 = Math.asin(
    sinLat1 * cosAngDist + cosLat1 * sinAngDist * Math.cos(bearing),
  );
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(bearing) * sinAngDist * cosLat1,
      cosAngDist - sinLat1 * Math.sin(lat2),
    );

  const newAlt = Math.max(0, alt + verticalRateMs * durationSec);

  return {
    lat: toDeg(lat2),
    lon: toDeg(lon2),
    alt: newAlt,
  };
}

/**
 * Aircraft Trajectory Prediction Engine.
 * Projects aircraft positions forward using current heading, speed,
 * and vertical rate along a great-circle path.
 */
export const trajectoryEngine: PredictionEngine = {
  id: ENGINE_ID,
  name: "Aircraft Trajectory (Linear)",
  description:
    "Projects aircraft positions forward based on heading, speed, and vertical rate",
  version: "1.0.0",
  targetLayers: ["aircraft"],

  predict(observed: EntityPosition[]): PredictionResult[] {
    const results: PredictionResult[] = [];

    for (const entity of observed) {
      // Need heading and speed to project
      if (entity.heading == null || entity.speed == null || entity.speed <= 0) {
        continue;
      }

      const verticalRate = entity.verticalRate ?? 0;

      for (const horizon of HORIZONS) {
        const projected = projectPosition(
          entity.lat,
          entity.lon,
          entity.alt,
          entity.heading,
          entity.speed,
          verticalRate,
          horizon.seconds,
        );

        const horizonMs = horizon.seconds * 1000;
        const predId = `pred:${entity.id}:${horizonMs}`;
        const labelSuffix = ` +${horizon.seconds}s`;

        results.push({
          position: {
            id: predId,
            lat: projected.lat,
            lon: projected.lon,
            alt: projected.alt,
            heading: entity.heading,
            speed: entity.speed,
            verticalRate: entity.verticalRate,
            timestamp: entity.timestamp + horizonMs,
            layerId: entity.layerId,
            classification: "predicted",
            label: entity.label ? entity.label + labelSuffix : predId,
          },
          confidence: horizon.confidence,
          engineId: ENGINE_ID,
          horizonMs,
          uncertaintyRadius: horizon.uncertaintyRadius,
        });
      }
    }

    return results;
  },
};
