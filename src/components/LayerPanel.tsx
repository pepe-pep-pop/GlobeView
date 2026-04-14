import { useEffect, useState } from "react";
import { useUiStore } from "../stores/uiStore";
import { entityStore } from "../stores/entityStore";
import type { LayerId } from "../types/entities";
import { DEFAULT_LAYERS } from "../types/layers";
import type { FilterId } from "../rendering/PostProcessingManager";
import { getActivePredictionCount } from "../predictions/predictionLoop";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { HISTORY_LAYERS } from "../services/timeTravel";

const FILTER_LABELS: Record<FilterId, string> = {
  nvg: "Night Vision (NVG)",
  thermal: "FLIR Thermal",
  scanlines: "CRT Scanlines",
};
const FILTER_IDS: FilterId[] = ["nvg", "thermal", "scanlines"];

const ENTITY_LAYER_IDS: LayerId[] = [
  "aircraft",
  "satellites",
  "earthquakes",
  "fires",
  "maritime",
  "events",
  "jamming",
  "outages",
  "airspace",
  "financial",
  "vbd",
];
const ALL_LAYER_IDS: LayerId[] = [
  "aircraft",
  "satellites",
  "nightlights",
  "earthquakes",
  "fires",
  "maritime",
  "events",
  "jamming",
  "outages",
  "airspace",
  "financial",
  "vbd",
];

export default function LayerPanel() {
  const layers = useUiStore((s) => s.layers);
  const toggleLayer = useUiStore((s) => s.toggleLayer);
  const filters = useUiStore((s) => s.filters);
  const toggleFilter = useUiStore((s) => s.toggleFilter);
  const predictions = useUiStore((s) => s.predictions);
  const togglePredictions = useUiStore((s) => s.togglePredictions);
  const anomalyEngineEnabled = useUiStore((s) => s.anomalyEngineEnabled);
  const toggleAnomalyEngine = useUiStore((s) => s.toggleAnomalyEngine);
  const historicalDate = useUiStore((s) => s.historicalDate);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [predictionCount, setPredictionCount] = useState(0);
  const isMobile = useMediaQuery("(max-width: 640px)");

  // Subscribe to entityStore for live counts (vanilla store, not React)
  useEffect(() => {
    const update = () => {
      const positions = entityStore.getState().positions;
      const next: Record<string, number> = {};
      for (const [, pos] of positions) {
        next[pos.layerId] = (next[pos.layerId] ?? 0) + 1;
      }
      setCounts(next);
      setPredictionCount(getActivePredictionCount());
    };
    update();
    const unsub = entityStore.subscribe(update);
    return unsub;
  }, []);

  const mergedPanelStyle: React.CSSProperties = isMobile
    ? { ...panelStyle, fontSize: 14, width: "100%", boxSizing: "border-box" }
    : panelStyle;

  const mergedLabelStyle: React.CSSProperties = isMobile
    ? { ...labelStyle, padding: "6px 0", minHeight: 32 }
    : labelStyle;

  return (
    <div style={mergedPanelStyle}>
      <div style={headerStyle}>Layers</div>
      {ALL_LAYER_IDS.map((id) => {
        const isLiveOnly = !!historicalDate && !HISTORY_LAYERS.has(id);
        return (
          <label
            key={id}
            style={{
              ...mergedLabelStyle,
              opacity: isLiveOnly ? 0.4 : 1,
              pointerEvents: isLiveOnly ? "none" : "auto",
            }}
          >
            <input
              type="checkbox"
              checked={layers[id]}
              onChange={() => toggleLayer(id)}
              disabled={isLiveOnly}
            />
            <span style={{ marginLeft: 6 }}>
              {DEFAULT_LAYERS[id].label}
              {isLiveOnly && (
                <span style={liveOnlyBadgeStyle}>LIVE ONLY</span>
              )}
              {ENTITY_LAYER_IDS.includes(id) && !isLiveOnly && (
                <span style={countStyle}>{counts[id] ?? 0}</span>
              )}
            </span>
          </label>
        );
      })}

      <div style={dividerStyle} />
      <div style={headerStyle}>Visual Filters</div>
      {FILTER_IDS.map((id) => (
        <label key={id} style={mergedLabelStyle}>
          <input
            type="checkbox"
            checked={filters[id]}
            onChange={() => toggleFilter(id)}
          />
          <span style={{ marginLeft: 6 }}>{FILTER_LABELS[id]}</span>
        </label>
      ))}

      <div style={dividerStyle} />
      <div style={headerStyle}>Predictions</div>
      <label style={mergedLabelStyle}>
        <input
          type="checkbox"
          checked={predictions}
          onChange={togglePredictions}
        />
        <span style={{ marginLeft: 6 }}>
          Enable Predictions
          <span style={countStyle}>{predictionCount}</span>
        </span>
      </label>
      <label style={mergedLabelStyle}>
        <input
          type="checkbox"
          checked={anomalyEngineEnabled}
          onChange={toggleAnomalyEngine}
        />
        <span style={{ marginLeft: 6 }}>Anomaly detection</span>
      </label>
    </div>
  );
}

const panelStyle: React.CSSProperties = {
  background: "rgba(0, 0, 0, 0.75)",
  color: "#e0e0e0",
  padding: "10px 14px",
  borderRadius: 6,
  fontFamily: "monospace",
  fontSize: 13,
  zIndex: 1000,
  backdropFilter: "blur(4px)",
  border: "1px solid rgba(255,255,255,0.1)",
};

const headerStyle: React.CSSProperties = {
  fontWeight: "bold",
  marginBottom: 8,
  fontSize: 14,
  color: "#fff",
};

const labelStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  padding: "3px 0",
  cursor: "pointer",
};

const countStyle: React.CSSProperties = {
  marginLeft: 6,
  color: "#888",
  fontSize: 11,
};

const liveOnlyBadgeStyle: React.CSSProperties = {
  marginLeft: 6,
  fontSize: 9,
  fontWeight: "bold",
  color: "#fbbf24",
  background: "rgba(251, 191, 36, 0.15)",
  padding: "1px 4px",
  borderRadius: 3,
  letterSpacing: "0.05em",
};

const dividerStyle: React.CSSProperties = {
  borderTop: "1px solid rgba(255,255,255,0.15)",
  margin: "8px 0",
};
