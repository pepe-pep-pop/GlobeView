import { useCallback, useEffect, useRef, useState } from "react";
import type { Viewer } from "cesium";
import { entityStore } from "../stores/entityStore";
import { useUiStore } from "../stores/uiStore";
import type { LayerId } from "../types/entities";
import {
  exportScreenshot,
  exportGeoJSON,
  exportKML,
  exportSession,
} from "../services/exporters";
import type { RecordedSession } from "../services/sessionRecorder";
import { useMediaQuery } from "../hooks/useMediaQuery";

/** Shared ref so Globe.tsx can inject the Cesium Viewer instance. */
let _exportViewer: Viewer | null = null;

/** Shared ref for the last recorded session, set by AlertsPanel on stop. */
let _lastSession: RecordedSession | null = null;

export function setLastSession(session: RecordedSession | null): void {
  _lastSession = session;
}

export function setExportViewer(viewer: Viewer | null): void {
  _exportViewer = viewer;
}

function getDisabledLayers(layers: Record<LayerId, boolean>): Set<LayerId> {
  const out = new Set<LayerId>();
  for (const k of Object.keys(layers) as LayerId[]) {
    if (!layers[k]) out.add(k);
  }
  return out;
}

export default function ExportMenu() {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const isMobile = useMediaQuery("(max-width: 640px)");

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const handleScreenshot = useCallback(() => {
    setOpen(false);
    if (_exportViewer) exportScreenshot(_exportViewer);
  }, []);

  const handleGeoJSON = useCallback(() => {
    setOpen(false);
    const positions = entityStore.getState().positions;
    const disabled = getDisabledLayers(useUiStore.getState().layers);
    exportGeoJSON(positions, disabled);
  }, []);

  const handleKML = useCallback(() => {
    setOpen(false);
    const positions = entityStore.getState().positions;
    const disabled = getDisabledLayers(useUiStore.getState().layers);
    exportKML(positions, disabled);
  }, []);

  const handleSession = useCallback(() => {
    setOpen(false);
    if (_lastSession) exportSession(_lastSession);
  }, []);

  const mergedContainerStyle: React.CSSProperties = isMobile
    ? { ...containerStyle, right: 6, bottom: 28, fontSize: 11 }
    : containerStyle;

  const mergedButtonStyle: React.CSSProperties = isMobile
    ? {
        ...buttonStyle,
        padding: "6px 10px",
        fontSize: 11,
        minHeight: 32,
      }
    : buttonStyle;

  const mergedMenuStyle: React.CSSProperties = isMobile
    ? { ...menuStyle, minWidth: 140, maxWidth: "calc(100vw - 20px)" }
    : menuStyle;

  const mergedItemStyle: React.CSSProperties = isMobile
    ? { ...itemStyle, padding: "10px 12px", fontSize: 12, minHeight: 36 }
    : itemStyle;

  const mergedItemStyleLast: React.CSSProperties = isMobile
    ? { ...mergedItemStyle, borderBottom: "none" }
    : itemStyleLast;

  return (
    <div ref={containerRef} style={mergedContainerStyle}>
      {open && (
        <div style={mergedMenuStyle}>
          <button style={mergedItemStyle} onClick={handleScreenshot}>
            Screenshot (PNG)
          </button>
          <button style={mergedItemStyle} onClick={handleGeoJSON}>
            GeoJSON
          </button>
          <button style={mergedItemStyle} onClick={handleKML}>
            KML
          </button>
          <button
            style={{
              ...mergedItemStyleLast,
              ...(_lastSession ? {} : disabledItemStyle),
            }}
            onClick={handleSession}
            disabled={!_lastSession}
          >
            Export Session
          </button>
        </div>
      )}
      <button style={mergedButtonStyle} onClick={() => setOpen((v) => !v)}>
        Export ▼
      </button>
    </div>
  );
}

/* ── Styles ── */

const containerStyle: React.CSSProperties = {
  position: "absolute",
  right: 10,
  // Sit above the Cesium attribution footer (~24px tall)
  bottom: 32,
  zIndex: 1000,
  display: "flex",
  flexDirection: "column",
  alignItems: "flex-end",
  fontFamily: "monospace",
  fontSize: 13,
};

const buttonStyle: React.CSSProperties = {
  background: "rgba(0, 0, 0, 0.75)",
  color: "#4ad0e0",
  padding: "6px 12px",
  borderRadius: 6,
  border: "1px solid rgba(255,255,255,0.15)",
  backdropFilter: "blur(4px)",
  fontFamily: "monospace",
  fontSize: 13,
  cursor: "pointer",
  outline: "none",
};

const menuStyle: React.CSSProperties = {
  marginBottom: 4,
  background: "rgba(0, 0, 0, 0.85)",
  border: "1px solid rgba(255,255,255,0.15)",
  borderRadius: 6,
  overflow: "hidden",
  backdropFilter: "blur(4px)",
  display: "flex",
  flexDirection: "column",
  minWidth: 160,
};

const itemStyle: React.CSSProperties = {
  padding: "8px 12px",
  background: "transparent",
  color: "#e0e0e0",
  border: "none",
  borderBottom: "1px solid rgba(255,255,255,0.08)",
  fontFamily: "monospace",
  fontSize: 13,
  textAlign: "left",
  cursor: "pointer",
  outline: "none",
};

const itemStyleLast: React.CSSProperties = {
  ...itemStyle,
  borderBottom: "none",
};

const disabledItemStyle: React.CSSProperties = {
  color: "#555",
  cursor: "default",
};
