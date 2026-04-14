import { useEffect, useState } from "react";
import { useUiStore } from "../stores/uiStore";
import { entityStore } from "../stores/entityStore";
import type { EntityPosition } from "../types/entities";
import { getPredictionMeta, type PredictionMeta } from "../predictions/predictionLoop";
import { useMediaQuery } from "../hooks/useMediaQuery";

export default function EntityDetail() {
  const selectedEntityId = useUiStore((s) => s.selectedEntityId);
  const selectEntity = useUiStore((s) => s.selectEntity);
  const [entity, setEntity] = useState<EntityPosition | null>(null);
  const [predMeta, setPredMeta] = useState<PredictionMeta | null>(null);
  const isMobile = useMediaQuery("(max-width: 640px)");

  useEffect(() => {
    if (!selectedEntityId) {
      setEntity(null);
      setPredMeta(null);
      return;
    }

    const update = () => {
      const pos = entityStore.getState().positions.get(selectedEntityId) ?? null;
      setEntity(pos);
      setPredMeta(pos ? getPredictionMeta(selectedEntityId) ?? null : null);
    };

    update();
    const unsub = entityStore.subscribe(update);
    return unsub;
  }, [selectedEntityId]);

  if (!selectedEntityId || !entity) return null;

  const mergedPanelStyle: React.CSSProperties = isMobile
    ? {
        ...panelStyle,
        top: "auto",
        right: 0,
        left: 0,
        bottom: 28, // above Cesium attribution
        width: "auto",
        maxHeight: "50vh",
        borderRadius: "8px 8px 0 0",
        borderBottom: "none",
        borderLeft: "none",
        borderRight: "none",
        borderTop: "1px solid rgba(255,255,255,0.15)",
      }
    : panelStyle;

  const mergedCloseButtonStyle: React.CSSProperties = isMobile
    ? { ...closeButtonStyle, minWidth: 32, minHeight: 32, fontSize: 14, padding: "4px 10px" }
    : closeButtonStyle;

  return (
    <div style={mergedPanelStyle}>
      <div style={headerRowStyle}>
        <div style={headerStyle}>Entity Detail</div>
        <button
          style={mergedCloseButtonStyle}
          onClick={() => selectEntity(null)}
          title="Close"
        >
          x
        </button>
      </div>

      <div style={dividerStyle} />

      <Row label="ID" value={entity.id} />
      {entity.label && <Row label="Label" value={entity.label} />}
      <Row label="Layer" value={entity.layerId} />
      <Row label="Classification" value={entity.classification} />

      <div style={dividerStyle} />

      <Row label="Latitude" value={entity.lat.toFixed(4) + "\u00B0"} />
      <Row label="Longitude" value={entity.lon.toFixed(4) + "\u00B0"} />
      <Row label="Altitude" value={formatAlt(entity.alt)} />
      {entity.speed != null && (
        <Row label="Speed" value={entity.speed.toFixed(1) + " m/s"} />
      )}
      {entity.heading != null && (
        <Row label="Heading" value={entity.heading.toFixed(1) + "\u00B0"} />
      )}
      {entity.verticalRate != null && (
        <Row label="V/S" value={entity.verticalRate.toFixed(1) + " m/s"} />
      )}
      <Row label="Timestamp" value={formatTimestamp(entity.timestamp)} />

      {predMeta && (
        <>
          <div style={dividerStyle} />
          <div style={subHeaderStyle}>Prediction</div>
          <Row label="Engine" value={predMeta.engineId} />
          <Row label="Confidence" value={predMeta.confidence.toFixed(0) + "%"} />
          <Row label="Horizon" value={formatDuration(predMeta.horizonMs)} />
          {predMeta.uncertaintyRadius != null && (
            <Row label="Uncertainty" value={predMeta.uncertaintyRadius.toFixed(0) + " m"} />
          )}
          <Row label="Expires" value={formatTimestamp(predMeta.expiresAt)} />
        </>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div style={rowStyle}>
      <span style={labelTextStyle}>{label}</span>
      <span style={valueTextStyle}>{value}</span>
    </div>
  );
}

function formatAlt(meters: number): string {
  if (meters > 10_000) return (meters / 1000).toFixed(1) + " km";
  return meters.toFixed(0) + " m";
}

function formatTimestamp(epochMs: number): string {
  return new Date(epochMs).toISOString().replace("T", " ").slice(0, 19) + "Z";
}

function formatDuration(ms: number): string {
  const sec = Math.round(ms / 1000);
  if (sec < 60) return sec + "s";
  if (sec < 3600) return Math.round(sec / 60) + "m";
  return (sec / 3600).toFixed(1) + "h";
}

/* ── Styles ── */

const panelStyle: React.CSSProperties = {
  position: "absolute",
  top: 320,
  right: 10,
  width: 260,
  background: "rgba(0, 0, 0, 0.78)",
  color: "#e0e0e0",
  padding: "10px 14px",
  borderRadius: 6,
  fontFamily: "monospace",
  fontSize: 12,
  zIndex: 1000,
  backdropFilter: "blur(4px)",
  border: "1px solid rgba(255,255,255,0.1)",
  maxHeight: "calc(100vh - 340px)",
  overflowY: "auto",
};

const headerRowStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
};

const headerStyle: React.CSSProperties = {
  fontWeight: "bold",
  fontSize: 14,
  color: "#fff",
};

const subHeaderStyle: React.CSSProperties = {
  fontWeight: "bold",
  fontSize: 12,
  color: "#aaf",
  marginBottom: 4,
};

const closeButtonStyle: React.CSSProperties = {
  background: "transparent",
  border: "1px solid rgba(255,255,255,0.2)",
  color: "#e0e0e0",
  borderRadius: 3,
  cursor: "pointer",
  padding: "1px 6px",
  fontFamily: "monospace",
  fontSize: 12,
  lineHeight: "16px",
};

const rowStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  padding: "2px 0",
};

const labelTextStyle: React.CSSProperties = {
  color: "#888",
  marginRight: 8,
  whiteSpace: "nowrap",
};

const valueTextStyle: React.CSSProperties = {
  color: "#e0e0e0",
  textAlign: "right",
  wordBreak: "break-all",
};

const dividerStyle: React.CSSProperties = {
  borderTop: "1px solid rgba(255,255,255,0.15)",
  margin: "6px 0",
};
