import { latLngToCell, cellToLatLng } from "h3-js";
import type { EntityPosition, LayerId } from "../types/entities";
import type { CellStats, LayerSummary, ReducedContext } from "./types";

/**
 * H3 resolution 4 ≈ 288 km average hex edge, ~1770 km² cells — reasonable
 * for continental-scale clusters. See https://h3geo.org/docs/core-library/restable
 */
export const H3_RESOLUTION = 4;

/** Z-score threshold for flagging cells as anomalously dense. */
const Z_THRESHOLD = 2.0;

/** Cap on number of flagged cells returned (top-N by count). */
const MAX_FLAGGED_CELLS = 20;

interface CellAccumulator {
  h3: string;
  count: number;
  layerCounts: Record<string, number>;
  speedSum: number;
  speedCount: number;
  altMin: number;
  altMax: number;
  hasAlt: boolean;
}

/** Strip characters that could enable prompt injection from any string. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function sanitizeString(s: string): string {
  return s.replace(/[<>`]/g, "");
}

/**
 * Very coarse continent/ocean classifier. Returns a human-readable region name
 * the LLM can cite in its briefings instead of hallucinating geography from
 * raw lat/lon numbers. Not meant to be precise — just accurate at the
 * continent/ocean granularity.
 */
export function classifyRegion(lat: number, lon: number): string {
  // Antarctic / Arctic first
  if (lat < -60) return "Antarctica";
  if (lat > 66) {
    if (lon > -10 && lon < 180) return "Arctic (Eurasian)";
    return "Arctic (North American)";
  }

  // Land masses (rough bounding boxes, priority order — first match wins)
  // Europe
  if (lat >= 36 && lat <= 71 && lon >= -10 && lon <= 40) return "Europe";
  // Africa (incl. Madagascar)
  if (lat >= -35 && lat <= 37 && lon >= -18 && lon <= 52) return "Africa";
  // Middle East
  if (lat >= 12 && lat <= 42 && lon >= 34 && lon <= 63) return "Middle East";
  // South Asia (India/Pakistan/Bangladesh/Sri Lanka)
  if (lat >= 5 && lat <= 38 && lon >= 60 && lon <= 97) return "South Asia";
  // East Asia (China/Korea/Japan/Mongolia)
  if (lat >= 18 && lat <= 55 && lon >= 97 && lon <= 150) return "East Asia";
  // Southeast Asia (incl. Philippines, Indonesia)
  if (lat >= -11 && lat <= 23 && lon >= 92 && lon <= 141) return "Southeast Asia";
  // Russia / Central Asia / Siberia
  if (lat >= 40 && lat <= 78 && lon >= 40 && lon <= 180) return "Russia / Central Asia";
  // Australia / Oceania
  if (lat >= -47 && lat <= -10 && lon >= 110 && lon <= 180) return "Australia / Oceania";
  if (lat >= -30 && lat <= 0 && lon >= 140 && lon <= 180) return "Melanesia";
  // North America (incl. Central America and Caribbean)
  if (lat >= 7 && lat <= 72 && lon >= -170 && lon <= -50) return "North America";
  // South America
  if (lat >= -56 && lat <= 13 && lon >= -82 && lon <= -34) return "South America";

  // Oceans (fallback by longitude/latitude bands)
  if (lat > 0) {
    if (lon >= -80 && lon <= 20) return "North Atlantic Ocean";
    if (lon >= 20 && lon <= 120) return "North Indian Ocean";
    if ((lon >= 120 && lon <= 180) || (lon >= -180 && lon <= -80))
      return "North Pacific Ocean";
  } else {
    if (lon >= -70 && lon <= 20) return "South Atlantic Ocean";
    if (lon >= 20 && lon <= 120) return "South Indian Ocean";
    if ((lon >= 120 && lon <= 180) || (lon >= -180 && lon <= -70))
      return "South Pacific Ocean";
  }

  return "Open Ocean";
}

export function reduceSnapshot(
  positions: Map<string, EntityPosition>,
): ReducedContext {
  const cells = new Map<string, CellAccumulator>();
  const layerSummary: Record<
    string,
    { count: number; speedSum: number; speedCount: number }
  > = {};

  let totalEntities = 0;

  for (const pos of positions.values()) {
    // Skip predictions — we analyze observed reality
    if (pos.classification === "predicted") continue;
    if (!Number.isFinite(pos.lat) || !Number.isFinite(pos.lon)) continue;

    totalEntities++;

    // Layer summary
    const layerKey = pos.layerId;
    let ls = layerSummary[layerKey];
    if (!ls) {
      ls = { count: 0, speedSum: 0, speedCount: 0 };
      layerSummary[layerKey] = ls;
    }
    ls.count++;
    if (typeof pos.speed === "number" && Number.isFinite(pos.speed)) {
      ls.speedSum += pos.speed;
      ls.speedCount++;
    }

    // H3 cell binning
    const h3 = latLngToCell(pos.lat, pos.lon, H3_RESOLUTION);
    let cell = cells.get(h3);
    if (!cell) {
      cell = {
        h3,
        count: 0,
        layerCounts: {},
        speedSum: 0,
        speedCount: 0,
        altMin: Infinity,
        altMax: -Infinity,
        hasAlt: false,
      };
      cells.set(h3, cell);
    }
    cell.count++;
    cell.layerCounts[layerKey] = (cell.layerCounts[layerKey] ?? 0) + 1;
    if (typeof pos.speed === "number" && Number.isFinite(pos.speed)) {
      cell.speedSum += pos.speed;
      cell.speedCount++;
    }
    if (typeof pos.alt === "number" && Number.isFinite(pos.alt)) {
      cell.hasAlt = true;
      if (pos.alt < cell.altMin) cell.altMin = pos.alt;
      if (pos.alt > cell.altMax) cell.altMax = pos.alt;
    }
  }

  // Compute z-scores on cell counts
  const counts: number[] = [];
  for (const c of cells.values()) counts.push(c.count);
  const n = counts.length;
  const mean = n > 0 ? counts.reduce((a, b) => a + b, 0) / n : 0;
  let variance = 0;
  for (const v of counts) variance += (v - mean) * (v - mean);
  variance = n > 0 ? variance / n : 0;
  const stddev = Math.sqrt(variance);

  // Flag cells where z > threshold
  const flagged: Array<CellStats & { _count: number }> = [];
  for (const c of cells.values()) {
    const z = stddev > 0 ? (c.count - mean) / stddev : 0;
    if (z > Z_THRESHOLD) {
      const [centerLat, centerLon] = cellToLatLng(c.h3);
      const stats: CellStats = {
        h3: c.h3,
        centerLat,
        centerLon,
        region: classifyRegion(centerLat, centerLon),
        count: c.count,
        layerCounts: { ...c.layerCounts },
      };
      if (c.speedCount > 0) {
        stats.avgSpeed = c.speedSum / c.speedCount;
      }
      if (c.hasAlt) {
        stats.altRange = [c.altMin, c.altMax];
      }
      flagged.push({ ...stats, _count: c.count });
    }
  }
  flagged.sort((a, b) => b._count - a._count);
  const flaggedCells: CellStats[] = flagged.slice(0, MAX_FLAGGED_CELLS).map((f) => {
    const { _count: _c, ...rest } = f;
    void _c;
    return rest;
  });

  // Finalize layer summary
  const finalLayerSummary: LayerSummary = {};
  for (const [layer, v] of Object.entries(layerSummary)) {
    const entry: { count: number; avgSpeed?: number } = { count: v.count };
    if (v.speedCount > 0) entry.avgSpeed = v.speedSum / v.speedCount;
    finalLayerSummary[layer as LayerId] = entry;
  }

  return {
    timestamp: Date.now(),
    totalEntities,
    layerSummary: finalLayerSummary,
    flaggedCells,
  };
}
