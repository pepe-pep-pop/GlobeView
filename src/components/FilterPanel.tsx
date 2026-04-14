import { useState } from "react";
import { useUiStore, type EntityFilters } from "../stores/uiStore";
import { useMediaQuery } from "../hooks/useMediaQuery";

type FilterKey = keyof EntityFilters;

interface FieldDef {
  key: FilterKey;
  label: string;
  unit: string;
}

const FIELDS: FieldDef[] = [
  { key: "altitudeMin", label: "Alt min", unit: "m" },
  { key: "altitudeMax", label: "Alt max", unit: "m" },
  { key: "speedMin", label: "Speed min", unit: "m/s" },
  { key: "speedMax", label: "Speed max", unit: "m/s" },
];

export default function FilterPanel() {
  const entityFilters = useUiStore((s) => s.entityFilters);
  const setEntityFilter = useUiStore((s) => s.setEntityFilter);
  const resetEntityFilters = useUiStore((s) => s.resetEntityFilters);
  const [collapsed, setCollapsed] = useState(false);
  const isMobile = useMediaQuery("(max-width: 640px)");

  const activeCount = FIELDS.reduce(
    (n, f) => n + (entityFilters[f.key] !== null ? 1 : 0),
    0,
  );

  const handleChange = (
    key: FilterKey,
    raw: string,
  ) => {
    const trimmed = raw.trim();
    if (trimmed === "") {
      setEntityFilter(key, null);
      return;
    }
    const v = Number(trimmed);
    if (Number.isFinite(v)) {
      setEntityFilter(key, v);
    }
  };

  const mergedPanelStyle: React.CSSProperties = isMobile
    ? {
        ...panelStyle,
        marginTop: 0,
        width: "100%",
        boxSizing: "border-box",
        minWidth: 0,
        fontSize: 14,
      }
    : panelStyle;

  const mergedHeaderRowStyle: React.CSSProperties = isMobile
    ? { ...headerRowStyle, minHeight: 32 }
    : headerRowStyle;

  const mergedInputStyle: React.CSSProperties = isMobile
    ? { ...inputStyle, width: 90, fontSize: 14, padding: "6px 8px", minHeight: 32 }
    : inputStyle;

  const mergedResetButtonStyle: React.CSSProperties = isMobile
    ? { ...resetButtonStyle, fontSize: 14, padding: "10px 12px", minHeight: 36 }
    : resetButtonStyle;

  return (
    <div style={mergedPanelStyle}>
      <div
        style={mergedHeaderRowStyle}
        onClick={() => setCollapsed((c) => !c)}
        role="button"
        aria-expanded={!collapsed}
      >
        <span style={headerStyle}>Entity Filters</span>
        <span style={headerMetaStyle}>
          {activeCount > 0 && (
            <span style={badgeStyle}>{activeCount}</span>
          )}
          <span style={caretStyle}>{collapsed ? "+" : "−"}</span>
        </span>
      </div>

      {!collapsed && (
        <>
          <div style={gridStyle}>
            {FIELDS.map((f) => {
              const val = entityFilters[f.key];
              return (
                <label key={f.key} style={fieldStyle}>
                  <span style={fieldLabelStyle}>{f.label}</span>
                  <span style={inputWrapStyle}>
                    <input
                      type="number"
                      inputMode="decimal"
                      value={val ?? ""}
                      placeholder="any"
                      onChange={(e) => handleChange(f.key, e.target.value)}
                      style={mergedInputStyle}
                    />
                    <span style={unitStyle}>{f.unit}</span>
                  </span>
                </label>
              );
            })}
          </div>

          <button
            type="button"
            onClick={resetEntityFilters}
            disabled={activeCount === 0}
            style={{
              ...mergedResetButtonStyle,
              opacity: activeCount === 0 ? 0.4 : 1,
              cursor: activeCount === 0 ? "default" : "pointer",
            }}
          >
            Reset
          </button>
        </>
      )}
    </div>
  );
}

const panelStyle: React.CSSProperties = {
  marginTop: 8,
  background: "rgba(0, 0, 0, 0.75)",
  color: "#e0e0e0",
  padding: "10px 14px",
  borderRadius: 6,
  fontFamily: "monospace",
  fontSize: 13,
  backdropFilter: "blur(4px)",
  border: "1px solid rgba(255,255,255,0.1)",
  minWidth: 220,
};

const headerRowStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  cursor: "pointer",
  userSelect: "none",
};

const headerStyle: React.CSSProperties = {
  fontWeight: "bold",
  fontSize: 14,
  color: "#fff",
};

const headerMetaStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 6,
};

const badgeStyle: React.CSSProperties = {
  background: "#3a7bd5",
  color: "#fff",
  fontSize: 10,
  fontWeight: "bold",
  padding: "1px 6px",
  borderRadius: 8,
  minWidth: 14,
  textAlign: "center",
};

const caretStyle: React.CSSProperties = {
  color: "#aaa",
  fontSize: 14,
  width: 12,
  textAlign: "center",
};

const gridStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "1fr",
  gap: 6,
  marginTop: 10,
};

const fieldStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 8,
};

const fieldLabelStyle: React.CSSProperties = {
  color: "#ccc",
  fontSize: 12,
};

const inputWrapStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 4,
};

const inputStyle: React.CSSProperties = {
  width: 72,
  background: "rgba(255,255,255,0.08)",
  border: "1px solid rgba(255,255,255,0.15)",
  borderRadius: 3,
  color: "#e0e0e0",
  fontFamily: "monospace",
  fontSize: 12,
  padding: "3px 6px",
  outline: "none",
};

const unitStyle: React.CSSProperties = {
  color: "#888",
  fontSize: 11,
  width: 26,
};

const resetButtonStyle: React.CSSProperties = {
  marginTop: 10,
  width: "100%",
  background: "rgba(255,255,255,0.08)",
  border: "1px solid rgba(255,255,255,0.15)",
  borderRadius: 3,
  color: "#e0e0e0",
  fontFamily: "monospace",
  fontSize: 12,
  padding: "5px 8px",
};
