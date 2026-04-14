import { useAlertStore } from "../stores/alertStore";
import type { BriefingResult } from "./types";
import { classifyRegion } from "./dataReducer";
import type { AnomalyFlag } from "./statAnomalyEngine";
import { entityStore } from "../stores/entityStore";

/** Minimum cluster size to publish an alert. */
const MIN_CLUSTER_SIZE = 3;
/** "Critical" severity boost threshold. */
const CRITICAL_CLUSTER_SIZE = 10;
/** Spatial clustering radius in km. */
const CLUSTER_RADIUS_KM = 100;
/** Dedup bucket length (ms). */
const DEDUP_BUCKET_MS = 10 * 60_000;
/** How far (km) an aircraft anomaly can be from a jamming zone to correlate. */
const JAMMING_CORRELATION_KM = 100;

/** Dedup cache: hash -> last emission epoch ms. Pruned lazily. */
const dedupCache = new Map<string, number>();

const EARTH_RADIUS_KM = 6371;
function toRad(d: number): number {
  return (d * Math.PI) / 180;
}

function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}

interface Cluster {
  flags: AnomalyFlag[];
  centroidLat: number;
  centroidLon: number;
}

/** Simple greedy radius clustering. O(n²) but n is small (usually <50). */
function clusterFlags(flags: AnomalyFlag[]): Cluster[] {
  const clusters: Cluster[] = [];
  for (const f of flags) {
    let added = false;
    for (const c of clusters) {
      const d = haversineKm(f.lat, f.lon, c.centroidLat, c.centroidLon);
      if (d <= CLUSTER_RADIUS_KM) {
        // Update running centroid
        const n = c.flags.length;
        c.centroidLat = (c.centroidLat * n + f.lat) / (n + 1);
        c.centroidLon = (c.centroidLon * n + f.lon) / (n + 1);
        c.flags.push(f);
        added = true;
        break;
      }
    }
    if (!added) {
      clusters.push({
        flags: [f],
        centroidLat: f.lat,
        centroidLon: f.lon,
      });
    }
  }
  return clusters;
}

function formatCoord(lat: number, lon: number): string {
  const latLetter = lat >= 0 ? "N" : "S";
  const lonLetter = lon >= 0 ? "E" : "W";
  return `[${Math.abs(lat).toFixed(2)}°${latLetter}, ${Math.abs(lon).toFixed(2)}°${lonLetter}]`;
}

function randomId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof (crypto as Crypto).randomUUID === "function"
  ) {
    return (crypto as Crypto).randomUUID();
  }
  return `anom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function hashCluster(centroidLat: number, centroidLon: number, now: number): string {
  const bucket = Math.floor(now / DEDUP_BUCKET_MS);
  const latKey = Math.round(centroidLat);
  const lonKey = Math.round(centroidLon);
  return `${latKey}:${lonKey}:${bucket}`;
}

function pruneDedupCache(now: number): void {
  const cutoff = now - 3 * DEDUP_BUCKET_MS;
  for (const [k, ts] of dedupCache) {
    if (ts < cutoff) dedupCache.delete(k);
  }
}

/**
 * Looks for jamming entities within CORRELATION_KM of the cluster centroid.
 * Returns true if any are found.
 */
function hasJammingCorrelation(lat: number, lon: number): boolean {
  const positions = entityStore.getState().positions;
  for (const pos of positions.values()) {
    if (pos.layerId !== "jamming") continue;
    const d = haversineKm(lat, lon, pos.lat, pos.lon);
    if (d <= JAMMING_CORRELATION_KM) return true;
  }
  return false;
}

/**
 * Examine fresh anomaly flags from a tick, cluster them, and publish alerts
 * for clusters of ≥ MIN_CLUSTER_SIZE that haven't already been alerted in the
 * current dedup bucket.
 */
export function publishAnomalyAlerts(freshFlags: AnomalyFlag[]): void {
  if (freshFlags.length < MIN_CLUSTER_SIZE) return;

  const now = Date.now();
  pruneDedupCache(now);

  const clusters = clusterFlags(freshFlags);

  for (const cluster of clusters) {
    if (cluster.flags.length < MIN_CLUSTER_SIZE) continue;

    const key = hashCluster(cluster.centroidLat, cluster.centroidLon, now);
    if (dedupCache.has(key)) continue;
    dedupCache.set(key, now);

    const count = cluster.flags.length;
    const region = classifyRegion(cluster.centroidLat, cluster.centroidLon);
    const coord = formatCoord(cluster.centroidLat, cluster.centroidLon);

    const layerSet = new Set<string>();
    let minLat = Infinity,
      maxLat = -Infinity,
      minLon = Infinity,
      maxLon = -Infinity;
    for (const f of cluster.flags) {
      layerSet.add(f.layerId);
      if (f.lat < minLat) minLat = f.lat;
      if (f.lat > maxLat) maxLat = f.lat;
      if (f.lon < minLon) minLon = f.lon;
      if (f.lon > maxLon) maxLon = f.lon;
    }
    // Pad degenerate single-point bounds so AlertsPanel "Locate" has a region.
    if (maxLat - minLat < 0.5) {
      minLat -= 0.25;
      maxLat += 0.25;
    }
    if (maxLon - minLon < 0.5) {
      minLon -= 0.25;
      maxLon += 0.25;
    }

    const affectedLayerIds = [...layerSet];
    let severity: BriefingResult["severity"] =
      count >= CRITICAL_CLUSTER_SIZE ? "critical" : "warning";

    let body = `Sudden speed/heading deviations detected in a cluster of ${count} entities near ${coord}. Affected layers: ${affectedLayerIds.join(", ")}.`;

    // Optional stretch: correlate with GPS jamming.
    const hasAircraft = cluster.flags.some((f) => f.layerId === "aircraft");
    if (
      hasAircraft &&
      hasJammingCorrelation(cluster.centroidLat, cluster.centroidLon)
    ) {
      severity = "critical";
      body += " ⚠ correlation with GPS jamming detected.";
    }

    const alert: BriefingResult = {
      id: randomId(),
      engineId: "stat-anomaly-v1",
      timestamp: now,
      severity,
      title: `${count} anomalies detected in ${region}`,
      body,
      affectedLayerIds,
      affectedRegion: { minLat, maxLat, minLon, maxLon },
    };

    useAlertStore.getState().addAlert(alert);
  }
}
