import { useState } from "react";
import Globe from "./components/Globe";
import Attribution from "./components/Attribution";
import LayerPanel from "./components/LayerPanel";
import FilterPanel from "./components/FilterPanel";
import EntityDetail from "./components/EntityDetail";
import SearchBar from "./components/SearchBar";
import ExportMenu from "./components/ExportMenu";
import AlertsPanel from "./components/AlertsPanel";
import TimeControlBar from "./components/TimeControlBar";
import { useMediaQuery } from "./hooks/useMediaQuery";

export default function App() {
  const isMobile = useMediaQuery("(max-width: 640px)");
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  return (
    <>
      <Globe />
      <SearchBar />

      {isMobile ? (
        <>
          <button
            type="button"
            aria-label="Open panels"
            aria-expanded={mobileDrawerOpen}
            style={hamburgerButtonStyle}
            onClick={() => setMobileDrawerOpen(true)}
          >
            <span style={hamburgerIconStyle}>
              <span style={hamburgerBarStyle} />
              <span style={hamburgerBarStyle} />
              <span style={hamburgerBarStyle} />
            </span>
          </button>

          {mobileDrawerOpen && (
            <div style={drawerOverlayStyle} onClick={() => setMobileDrawerOpen(false)}>
              <div
                style={drawerStyle}
                onClick={(e) => e.stopPropagation()}
              >
                <div style={drawerHeaderStyle}>
                  <span style={drawerTitleStyle}>Controls</span>
                  <button
                    type="button"
                    aria-label="Close panels"
                    style={drawerCloseButtonStyle}
                    onClick={() => setMobileDrawerOpen(false)}
                  >
                    x
                  </button>
                </div>
                <div style={drawerContentStyle}>
                  <LayerPanel />
                  <FilterPanel />
                </div>
              </div>
            </div>
          )}
        </>
      ) : (
        <div style={topRightStackStyle}>
          <LayerPanel />
          <FilterPanel />
        </div>
      )}

      <EntityDetail />
      <AlertsPanel />
      <TimeControlBar />
      <ExportMenu />
      <Attribution />
    </>
  );
}

const topRightStackStyle: React.CSSProperties = {
  position: "absolute",
  top: 10,
  right: 10,
  display: "flex",
  flexDirection: "column",
  alignItems: "flex-end",
  gap: 8,
  zIndex: 1000,
  maxHeight: "calc(100vh - 20px)",
  overflowY: "auto",
};

const hamburgerButtonStyle: React.CSSProperties = {
  position: "absolute",
  top: 10,
  right: 10,
  width: 40,
  height: 40,
  zIndex: 1002,
  background: "rgba(0, 0, 0, 0.75)",
  border: "1px solid rgba(255,255,255,0.15)",
  borderRadius: 6,
  backdropFilter: "blur(4px)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  cursor: "pointer",
  padding: 0,
  outline: "none",
};

const hamburgerIconStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  justifyContent: "space-between",
  width: 20,
  height: 14,
};

const hamburgerBarStyle: React.CSSProperties = {
  display: "block",
  height: 2,
  width: "100%",
  background: "#e0e0e0",
  borderRadius: 1,
};

const drawerOverlayStyle: React.CSSProperties = {
  position: "fixed",
  inset: 0,
  background: "rgba(0, 0, 0, 0.5)",
  zIndex: 2000,
  display: "flex",
  justifyContent: "flex-end",
};

const drawerStyle: React.CSSProperties = {
  width: "100%",
  maxWidth: 360,
  height: "100%",
  background: "rgba(10, 10, 10, 0.95)",
  borderLeft: "1px solid rgba(255,255,255,0.1)",
  backdropFilter: "blur(6px)",
  display: "flex",
  flexDirection: "column",
  color: "#e0e0e0",
  fontFamily: "monospace",
};

const drawerHeaderStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  padding: "10px 14px",
  borderBottom: "1px solid rgba(255,255,255,0.1)",
  flexShrink: 0,
};

const drawerTitleStyle: React.CSSProperties = {
  color: "#fff",
  fontWeight: "bold",
  fontSize: 14,
};

const drawerCloseButtonStyle: React.CSSProperties = {
  background: "transparent",
  border: "1px solid rgba(255,255,255,0.2)",
  color: "#e0e0e0",
  borderRadius: 3,
  cursor: "pointer",
  padding: "4px 10px",
  fontFamily: "monospace",
  fontSize: 14,
  minWidth: 32,
  minHeight: 32,
};

const drawerContentStyle: React.CSSProperties = {
  flex: 1,
  overflowY: "auto",
  padding: 12,
  display: "flex",
  flexDirection: "column",
  gap: 8,
};
