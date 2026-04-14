import type React from "react";
import { flyToRectangle } from "../services/cameraControl";

/**
 * Shared helpers for parsing `[LAT°N|S, LON°E|W]` coordinate patterns and
 * rendering them as clickable badges that fly the camera to the location.
 *
 * Used by both the alerts list and the Q&A chat in AlertsPanel so assistant
 * messages get coordinate linkification for free.
 */

const COORD_RE =
  /\[\s*-?(\d+(?:\.\d+)?)\s*°?\s*([NS])\s*,\s*-?(\d+(?:\.\d+)?)\s*°?\s*([EW])\s*\]/gi;

/** Palette for clustering nearby coords — dark-theme friendly, 8 colors. */
export const COORD_PALETTE = [
  { fg: "#9ccaff", bg: "rgba(95, 168, 255, 0.18)", border: "rgba(95, 168, 255, 0.55)" },
  { fg: "#ffcf7d", bg: "rgba(255, 179, 71, 0.18)", border: "rgba(255, 179, 71, 0.55)" },
  { fg: "#9fe3a0", bg: "rgba(125, 212, 127, 0.18)", border: "rgba(125, 212, 127, 0.55)" },
  { fg: "#eda0f5", bg: "rgba(227, 107, 240, 0.18)", border: "rgba(227, 107, 240, 0.55)" },
  { fg: "#7fe0ed", bg: "rgba(79, 208, 224, 0.18)", border: "rgba(79, 208, 224, 0.55)" },
  { fg: "#ff9a9a", bg: "rgba(255, 107, 107, 0.18)", border: "rgba(255, 107, 107, 0.55)" },
  { fg: "#c9b8ff", bg: "rgba(179, 157, 255, 0.18)", border: "rgba(179, 157, 255, 0.55)" },
  { fg: "#e5e5a0", bg: "rgba(224, 224, 107, 0.18)", border: "rgba(224, 224, 107, 0.55)" },
] as const;

const CLUSTER_RADIUS_DEG = 10;

export type ClusterMap = Map<string, number>;

interface ParsedCoord {
  lat: number;
  lon: number;
  label: string;
}

function coordKey(lat: number, lon: number): string {
  return `${lat.toFixed(3)},${lon.toFixed(3)}`;
}

function parseAllCoords(text: string): ParsedCoord[] {
  const out: ParsedCoord[] = [];
  COORD_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = COORD_RE.exec(text)) !== null) {
    const latNum = parseFloat(m[1]);
    const lonNum = parseFloat(m[3]);
    const lat = m[2].toUpperCase() === "S" ? -latNum : latNum;
    const lon = m[4].toUpperCase() === "W" ? -lonNum : lonNum;
    out.push({ lat, lon, label: m[0] });
  }
  return out;
}

export function buildClusterMap(texts: string[]): ClusterMap {
  const all: ParsedCoord[] = [];
  for (const t of texts) all.push(...parseAllCoords(t));

  const clusters: { centroidLat: number; centroidLon: number; count: number }[] = [];
  const assignment = new Map<string, number>();

  for (const c of all) {
    const key = coordKey(c.lat, c.lon);
    if (assignment.has(key)) continue;
    let best = -1;
    let bestDist = Infinity;
    for (let i = 0; i < clusters.length; i++) {
      const cl = clusters[i];
      const dLat = cl.centroidLat - c.lat;
      const dLon = cl.centroidLon - c.lon;
      const dist = Math.sqrt(dLat * dLat + dLon * dLon);
      if (dist < bestDist && dist <= CLUSTER_RADIUS_DEG) {
        bestDist = dist;
        best = i;
      }
    }
    if (best >= 0) {
      const cl = clusters[best];
      cl.centroidLat = (cl.centroidLat * cl.count + c.lat) / (cl.count + 1);
      cl.centroidLon = (cl.centroidLon * cl.count + c.lon) / (cl.count + 1);
      cl.count++;
      assignment.set(key, best);
    } else {
      clusters.push({ centroidLat: c.lat, centroidLon: c.lon, count: 1 });
      assignment.set(key, clusters.length - 1);
    }
  }
  return assignment;
}

export function renderBodyWithCoords(
  text: string,
  clusterMap: ClusterMap,
): React.ReactNode {
  const parts: React.ReactNode[] = [];
  let lastIdx = 0;
  let m: RegExpExecArray | null;
  COORD_RE.lastIndex = 0;
  let key = 0;
  while ((m = COORD_RE.exec(text)) !== null) {
    if (m.index > lastIdx) {
      parts.push(text.slice(lastIdx, m.index));
    }
    const latNum = parseFloat(m[1]);
    const lonNum = parseFloat(m[3]);
    const lat = m[2].toUpperCase() === "S" ? -latNum : latNum;
    const lon = m[4].toUpperCase() === "W" ? -lonNum : lonNum;
    const clusterIdx = clusterMap.get(coordKey(lat, lon)) ?? 0;
    const color = COORD_PALETTE[clusterIdx % COORD_PALETTE.length];
    parts.push(
      <CoordBadge
        key={`c-${key++}`}
        lat={lat}
        lon={lon}
        label={m[0]}
        color={color}
      />,
    );
    lastIdx = m.index + m[0].length;
  }
  if (lastIdx < text.length) {
    parts.push(text.slice(lastIdx));
  }
  return parts.length > 0 ? parts : text;
}

export function CoordBadge({
  lat,
  lon,
  label,
  color,
}: {
  lat: number;
  lon: number;
  label: string;
  color: (typeof COORD_PALETTE)[number];
}) {
  const onClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const pad = 2;
    flyToRectangle({
      minLat: lat - pad,
      maxLat: lat + pad,
      minLon: lon - pad,
      maxLon: lon + pad,
    });
  };
  return (
    <button
      type="button"
      style={{
        ...coordBadgeStyle,
        background: color.bg,
        color: color.fg,
        borderColor: color.border,
      }}
      onClick={onClick}
      title="Locate"
    >
      {label}
    </button>
  );
}

const coordBadgeStyle: React.CSSProperties = {
  display: "inline-block",
  borderStyle: "solid",
  borderWidth: 1,
  borderRadius: 3,
  padding: "0 4px",
  margin: "0 2px",
  fontFamily: "monospace",
  fontSize: 10,
  cursor: "pointer",
  verticalAlign: "baseline",
};
