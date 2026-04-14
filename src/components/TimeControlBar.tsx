import { useState } from "react";
import { useUiStore } from "../stores/uiStore";
import { enterHistoricalMode, exitHistoricalMode } from "../services/timeTravel";
import { useMediaQuery } from "../hooks/useMediaQuery";

function todayStr(): string {
  const d = new Date();
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export default function TimeControlBar() {
  const historicalDate = useUiStore((s) => s.historicalDate);
  const [dateInput, setDateInput] = useState("");
  const [loading, setLoading] = useState(false);
  const isMobile = useMediaQuery("(max-width: 640px)");

  const handleGo = async () => {
    if (!dateInput || loading) return;
    setLoading(true);
    try {
      await enterHistoricalMode(dateInput);
    } catch (err) {
      console.error("[TimeControlBar] failed to enter historical mode:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleBack = async () => {
    if (loading) return;
    setLoading(true);
    try {
      await exitHistoricalMode();
    } catch (err) {
      console.error("[TimeControlBar] failed to exit historical mode:", err);
    } finally {
      setLoading(false);
    }
  };

  const containerStyle: React.CSSProperties = {
    position: "fixed",
    bottom: 30,
    left: "50%",
    transform: "translateX(-50%)",
    zIndex: 999,
    background: "rgba(0, 0, 0, 0.8)",
    backdropFilter: "blur(6px)",
    border: "1px solid rgba(255,255,255,0.15)",
    borderRadius: 6,
    padding: isMobile ? "10px 12px" : "8px 14px",
    display: "flex",
    alignItems: "center",
    gap: isMobile ? 8 : 10,
    fontFamily: "monospace",
    fontSize: 13,
    color: "#e0e0e0",
    flexWrap: isMobile ? "wrap" : "nowrap",
    width: isMobile ? "calc(100% - 24px)" : "auto",
    boxSizing: "border-box",
    justifyContent: isMobile ? "center" : "flex-start",
  };

  const inputStyle: React.CSSProperties = {
    background: "rgba(255,255,255,0.1)",
    border: "1px solid rgba(255,255,255,0.2)",
    borderRadius: 4,
    color: "#e0e0e0",
    fontFamily: "monospace",
    fontSize: 13,
    padding: isMobile ? "6px 8px" : "4px 8px",
    minHeight: isMobile ? 36 : "auto",
    colorScheme: "dark",
  };

  const buttonStyle: React.CSSProperties = {
    background: "rgba(255,255,255,0.1)",
    border: "1px solid rgba(255,255,255,0.2)",
    borderRadius: 4,
    color: "#e0e0e0",
    fontFamily: "monospace",
    fontSize: 13,
    padding: isMobile ? "6px 14px" : "4px 12px",
    cursor: loading ? "wait" : "pointer",
    minHeight: isMobile ? 36 : "auto",
    whiteSpace: "nowrap",
  };

  const liveButtonStyle: React.CSSProperties = {
    ...buttonStyle,
    background: "rgba(0, 200, 100, 0.2)",
    borderColor: "rgba(0, 200, 100, 0.4)",
    color: "#4ade80",
  };

  const statusStyle: React.CSSProperties = {
    fontWeight: "bold",
    fontSize: 12,
    letterSpacing: "0.05em",
  };

  return (
    <div style={containerStyle}>
      {/* Status indicator */}
      {historicalDate ? (
        <span style={{ ...statusStyle, color: "#fbbf24" }}>
          HISTORICAL: {historicalDate}
        </span>
      ) : (
        <span style={{ ...statusStyle, color: "#4ade80" }}>LIVE</span>
      )}

      {/* Date picker + Go */}
      {!historicalDate && (
        <>
          <input
            type="date"
            value={dateInput}
            max={todayStr()}
            onChange={(e) => setDateInput(e.target.value)}
            style={inputStyle}
            aria-label="Select historical date"
          />
          <button
            type="button"
            style={buttonStyle}
            disabled={!dateInput || loading}
            onClick={handleGo}
          >
            {loading ? "Loading..." : "Go"}
          </button>
        </>
      )}

      {/* Back to Live */}
      {historicalDate && (
        <button
          type="button"
          style={liveButtonStyle}
          disabled={loading}
          onClick={handleBack}
        >
          {loading ? "Loading..." : "Back to Live"}
        </button>
      )}

      {/* Info text */}
      <span style={{ fontSize: 10, color: "#888", marginLeft: isMobile ? 0 : 4 }}>
        Earthquakes, fires, events only
      </span>
    </div>
  );
}
