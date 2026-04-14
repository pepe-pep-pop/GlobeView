import { useEffect, useRef, useState, useCallback } from "react";
import { useUiStore } from "../stores/uiStore";
import { entityStore } from "../stores/entityStore";
import type { EntityPosition } from "../types/entities";
import { useMediaQuery } from "../hooks/useMediaQuery";

/** Exposed so Globe.tsx can set the viewer reference for flyTo. */
let _flyToEntity: ((pos: EntityPosition) => void) | null = null;

export function setFlyToHandler(handler: ((pos: EntityPosition) => void) | null): void {
  _flyToEntity = handler;
}

const MAX_RESULTS = 10;

export default function SearchBar() {
  const searchQuery = useUiStore((s) => s.searchQuery);
  const setSearchQuery = useUiStore((s) => s.setSearchQuery);
  const selectEntity = useUiStore((s) => s.selectEntity);
  const [results, setResults] = useState<EntityPosition[]>([]);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const isMobile = useMediaQuery("(max-width: 640px)");

  // Search entities whenever query changes
  useEffect(() => {
    if (!searchQuery.trim()) {
      setResults([]);
      setOpen(false);
      return;
    }

    const q = searchQuery.toLowerCase();
    const positions = entityStore.getState().positions;
    const matches: EntityPosition[] = [];

    for (const pos of positions.values()) {
      if (!pos.label) continue;
      if (pos.label.toLowerCase().includes(q)) {
        matches.push(pos);
        if (matches.length >= MAX_RESULTS) break;
      }
    }

    setResults(matches);
    setOpen(matches.length > 0);
  }, [searchQuery]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const handleSelect = useCallback(
    (pos: EntityPosition) => {
      selectEntity(pos.id);
      setOpen(false);
      setSearchQuery("");
      if (_flyToEntity) _flyToEntity(pos);
    },
    [selectEntity, setSearchQuery],
  );

  const mergedContainerStyle: React.CSSProperties = isMobile
    ? {
        ...containerStyle,
        left: 12,
        right: 60, // leave room for hamburger button
        transform: "none",
        width: "auto",
        maxWidth: 400,
      }
    : containerStyle;

  const mergedInputStyle: React.CSSProperties = isMobile
    ? { ...inputStyle, padding: "10px 12px", fontSize: 14, minHeight: 40 }
    : inputStyle;

  return (
    <div ref={containerRef} style={mergedContainerStyle}>
      <input
        type="text"
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        onFocus={() => {
          if (results.length > 0) setOpen(true);
        }}
        placeholder="Search entities..."
        style={mergedInputStyle}
      />
      {open && results.length > 0 && (
        <div style={dropdownStyle}>
          {results.map((pos) => (
            <button
              key={pos.id}
              style={resultStyle}
              onClick={() => handleSelect(pos)}
            >
              <span style={resultLabelStyle}>{pos.label ?? pos.id}</span>
              <span style={resultMetaStyle}>{pos.layerId}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── Styles ── */

const containerStyle: React.CSSProperties = {
  position: "absolute",
  top: 10,
  left: "50%",
  transform: "translateX(-50%)",
  zIndex: 1001,
  width: 320,
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "8px 12px",
  background: "rgba(0, 0, 0, 0.75)",
  color: "#e0e0e0",
  border: "1px solid rgba(255,255,255,0.15)",
  borderRadius: 6,
  fontFamily: "monospace",
  fontSize: 13,
  outline: "none",
  backdropFilter: "blur(4px)",
  boxSizing: "border-box",
};

const dropdownStyle: React.CSSProperties = {
  marginTop: 2,
  background: "rgba(0, 0, 0, 0.85)",
  border: "1px solid rgba(255,255,255,0.15)",
  borderRadius: 6,
  overflow: "hidden",
  backdropFilter: "blur(4px)",
};

const resultStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  width: "100%",
  padding: "6px 12px",
  background: "transparent",
  color: "#e0e0e0",
  border: "none",
  borderBottom: "1px solid rgba(255,255,255,0.06)",
  fontFamily: "monospace",
  fontSize: 12,
  cursor: "pointer",
  textAlign: "left",
};

const resultLabelStyle: React.CSSProperties = {
  color: "#fff",
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
  marginRight: 8,
};

const resultMetaStyle: React.CSSProperties = {
  color: "#666",
  fontSize: 11,
  flexShrink: 0,
};
