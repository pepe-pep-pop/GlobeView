import type { Viewer } from "cesium";
import type { EntityPosition, LayerId } from "../types/entities";
import type { RecordedSession } from "./sessionRecorder";

/** Format timestamp as YYYYMMDD-HHMMSS for filenames. */
function timestamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return (
    `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}` +
    `-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
  );
}

/** Trigger a download for a blob via a hidden anchor element. */
function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Revoke on next tick to allow the download to start
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Trigger a download from a data URL (used for canvas.toDataURL). */
function triggerDataUrlDownload(dataUrl: string, filename: string): void {
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/** Escape the minimal set of characters for safe inclusion in KML text nodes. */
function escapeXml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Capture the current Cesium canvas as a PNG and trigger a download.
 * Forces a render first so this works with `requestRenderMode: true`.
 */
export function exportScreenshot(viewer: Viewer): void {
  if (viewer.isDestroyed()) return;
  // Force a synchronous render so the backing canvas holds current pixels
  // (required when Cesium is in requestRenderMode).
  viewer.scene.requestRender();
  viewer.scene.render();
  const canvas = viewer.canvas;
  const dataUrl = canvas.toDataURL("image/png");
  triggerDataUrlDownload(dataUrl, `globeview-${timestamp()}.png`);
}

interface GeoJsonFeature {
  type: "Feature";
  geometry: {
    type: "Point";
    coordinates: [number, number, number];
  };
  properties: {
    id: string;
    label: string | null;
    layerId: LayerId;
    classification: EntityPosition["classification"];
    speed: number | null;
    heading: number | null;
    timestamp: number;
  };
}

interface GeoJsonFeatureCollection {
  type: "FeatureCollection";
  features: GeoJsonFeature[];
}

/** Collect entities from the store, excluding positions whose layer is disabled. */
function collectVisible(
  positions: Map<string, EntityPosition>,
  disabledLayers: Set<LayerId>,
): EntityPosition[] {
  const out: EntityPosition[] = [];
  for (const pos of positions.values()) {
    if (disabledLayers.has(pos.layerId)) continue;
    out.push(pos);
  }
  return out;
}

/** Export visible entities as a GeoJSON FeatureCollection. */
export function exportGeoJSON(
  positions: Map<string, EntityPosition>,
  disabledLayers: Set<LayerId>,
): void {
  const visible = collectVisible(positions, disabledLayers);
  const fc: GeoJsonFeatureCollection = {
    type: "FeatureCollection",
    features: visible.map((p) => ({
      type: "Feature",
      geometry: {
        type: "Point",
        coordinates: [p.lon, p.lat, p.alt],
      },
      properties: {
        id: p.id,
        label: p.label ?? null,
        layerId: p.layerId,
        classification: p.classification,
        speed: p.speed ?? null,
        heading: p.heading ?? null,
        timestamp: p.timestamp,
      },
    })),
  };
  const blob = new Blob([JSON.stringify(fc, null, 2)], {
    type: "application/geo+json",
  });
  triggerDownload(blob, `globeview-${timestamp()}.geojson`);
}

/** Export visible entities as a KML document, grouped by layer into Folders. */
export function exportKML(
  positions: Map<string, EntityPosition>,
  disabledLayers: Set<LayerId>,
): void {
  const visible = collectVisible(positions, disabledLayers);

  // Group by layerId
  const byLayer = new Map<LayerId, EntityPosition[]>();
  for (const p of visible) {
    let arr = byLayer.get(p.layerId);
    if (!arr) {
      arr = [];
      byLayer.set(p.layerId, arr);
    }
    arr.push(p);
  }

  const lines: string[] = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push('<kml xmlns="http://www.opengis.net/kml/2.2">');
  lines.push("  <Document>");
  lines.push(`    <name>GlobeView Export ${escapeXml(timestamp())}</name>`);

  for (const [layerId, items] of byLayer) {
    lines.push("    <Folder>");
    lines.push(`      <name>${escapeXml(layerId)}</name>`);
    for (const p of items) {
      const name = escapeXml(p.label ?? p.id);
      const description = escapeXml(
        [
          `id: ${p.id}`,
          `layer: ${p.layerId}`,
          `classification: ${p.classification}`,
          p.speed != null ? `speed: ${p.speed} m/s` : null,
          p.heading != null ? `heading: ${p.heading}°` : null,
          `timestamp: ${new Date(p.timestamp).toISOString()}`,
        ]
          .filter((x): x is string => x !== null)
          .join("\n"),
      );
      lines.push("      <Placemark>");
      lines.push(`        <name>${name}</name>`);
      lines.push(`        <description>${description}</description>`);
      lines.push("        <Point>");
      lines.push(
        `          <coordinates>${p.lon},${p.lat},${p.alt}</coordinates>`,
      );
      lines.push("          <altitudeMode>absolute</altitudeMode>");
      lines.push("        </Point>");
      lines.push("      </Placemark>");
    }
    lines.push("    </Folder>");
  }

  lines.push("  </Document>");
  lines.push("</kml>");

  const blob = new Blob([lines.join("\n")], {
    type: "application/vnd.google-earth.kml+xml",
  });
  triggerDownload(blob, `globeview-${timestamp()}.kml`);
}

/** Export a recorded session as a JSON file. */
export function exportSession(session: RecordedSession): void {
  const blob = new Blob([JSON.stringify(session, null, 2)], {
    type: "application/json",
  });
  triggerDownload(blob, `globeview-session-${timestamp()}.json`);
}
