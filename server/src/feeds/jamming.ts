import { broadcast } from "../lib/feedManager.js";

interface AircraftWithNic {
  id: string;
  lat: number;
  lon: number;
  alt: number;
  nic?: number;
  nacP?: number;
}

interface JammingZone {
  id: string;
  lat: number;
  lon: number;
  count: number;
  severity: "potential" | "severe";
}

const CLUSTER_RADIUS_DEG = 2; // ~220 km at equator

/**
 * Cluster nearby low-NIC aircraft into jamming zones.
 * Called by the ADSB feed after each poll.
 */
export function computeJammingZones(aircraft: AircraftWithNic[]): void {
  // Filter aircraft with low NIC
  const lowNic = aircraft.filter(
    (ac) => ac.nic != null && ac.nic < 7 && ac.lat != null && ac.lon != null,
  );

  if (lowNic.length === 0) {
    broadcast("jamming", { timestamp: Date.now(), zones: [] });
    return;
  }

  // Simple grid-based clustering
  const clusters = new Map<string, { lats: number[]; lons: number[]; severe: number }>();

  for (const ac of lowNic) {
    const key = `${Math.round(ac.lat / CLUSTER_RADIUS_DEG)}:${Math.round(ac.lon / CLUSTER_RADIUS_DEG)}`;
    let cluster = clusters.get(key);
    if (!cluster) {
      cluster = { lats: [], lons: [], severe: 0 };
      clusters.set(key, cluster);
    }
    cluster.lats.push(ac.lat);
    cluster.lons.push(ac.lon);
    if (ac.nic === 0) cluster.severe++;
  }

  const zones: JammingZone[] = [];
  let i = 0;
  for (const [, cluster] of clusters) {
    if (cluster.lats.length < 2) continue; // need at least 2 aircraft to form a zone
    const lat = cluster.lats.reduce((a, b) => a + b, 0) / cluster.lats.length;
    const lon = cluster.lons.reduce((a, b) => a + b, 0) / cluster.lons.length;
    zones.push({
      id: `jamming:${i++}`,
      lat,
      lon,
      count: cluster.lats.length,
      severity: cluster.severe > 0 ? "severe" : "potential",
    });
  }

  if (zones.length > 0) {
    console.log(`[jamming] ${zones.length} zones (${lowNic.length} low-NIC aircraft)`);
  }
  broadcast("jamming", { timestamp: Date.now(), zones });
}
