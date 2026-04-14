import { useCallback, useEffect, useRef, useState } from "react";
import { useAlertStore } from "../stores/alertStore";
import { useQaStore } from "../stores/qaStore";
import { flyToRectangle } from "../services/cameraControl";
import { triggerAnalysisNow } from "../analysis/analysisLoop";
import { useMediaQuery } from "../hooks/useMediaQuery";
import type { BriefingResult } from "../analysis/types";
import {
  buildClusterMap,
  renderBodyWithCoords,
} from "./coordBadge";
import {
  startRecording,
  stopRecording,
  isRecording as checkIsRecording,
  getRecordingDuration,
} from "../services/sessionRecorder";
import { exportSession } from "../services/exporters";
import { setLastSession } from "./ExportMenu";

function formatDuration(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function AlertsPanel() {
  const alerts = useAlertStore((s) => s.alerts);
  const isRunning = useAlertStore((s) => s.isRunning);
  const [collapsed, setCollapsed] = useState(false);
  const isMobile = useMediaQuery("(max-width: 640px)");
  const [recActive, setRecActive] = useState(false);
  const [recDuration, setRecDuration] = useState(0);

  // Tick the duration display every second while recording
  useEffect(() => {
    if (!recActive) return;
    const id = setInterval(() => {
      setRecDuration(getRecordingDuration());
    }, 1000);
    return () => clearInterval(id);
  }, [recActive]);

  const toggleRecording = useCallback(() => {
    if (checkIsRecording()) {
      const session = stopRecording();
      setRecActive(false);
      setRecDuration(0);
      setLastSession(session);
      exportSession(session);
    } else {
      startRecording();
      setRecActive(true);
      setRecDuration(0);
    }
  }, []);

  const panel: React.CSSProperties = isMobile
    ? {
        ...panelStyle,
        left: 0,
        right: 0,
        bottom: 28,
        width: "auto",
        maxWidth: "none",
        maxHeight: "70vh",
        borderRadius: "8px 8px 0 0",
      }
    : panelStyle;

  const bodyMaxHeight = isMobile ? "calc(40vh - 60px)" : 280;

  return (
    <div style={panel}>
      <div
        style={headerStyle}
        onClick={() => setCollapsed((c) => !c)}
        role="button"
        tabIndex={0}
      >
        <span style={headerTitleStyle}>
          Analysis
          <span style={badgeStyle}>{alerts.length}</span>
          {isRunning && <span style={runningDotStyle} title="Running" />}
        </span>
        <span style={collapseIconStyle}>{collapsed ? "+" : "−"}</span>
      </div>

      {!collapsed && (
        <>
          <div style={toolbarStyle}>
            <button
              type="button"
              style={recActive ? recButtonActiveStyle : recButtonStyle}
              onClick={(e) => {
                e.stopPropagation();
                toggleRecording();
              }}
              title={recActive ? "Stop recording & export" : "Start recording session"}
            >
              <span
                style={{
                  ...recDotStyle,
                  background: recActive ? "#ff3b3b" : "#666",
                }}
              />
              REC
              {recActive && (
                <span style={recTimerStyle}>{formatDuration(recDuration)}</span>
              )}
            </button>
            <button
              type="button"
              style={runButtonStyle}
              onClick={(e) => {
                e.stopPropagation();
                triggerAnalysisNow();
              }}
              disabled={isRunning}
              title="Run briefing now"
            >
              {isRunning ? "Running..." : "Run now"}
            </button>
          </div>

          <div style={{ ...listStyle, maxHeight: bodyMaxHeight }}>
            {alerts.length === 0 ? (
              <div style={emptyStyle}>No alerts yet. Next briefing in ≤ 5 min.</div>
            ) : (
              <>
                {/* Separate AI briefings from statistical anomaly alerts */}
                {(() => {
                  const aiBriefs = alerts.filter((a) => a.engineId !== "stat-anomaly-v1");
                  const anomalies = alerts.filter((a) => a.engineId === "stat-anomaly-v1");
                  return (
                    <>
                      {aiBriefs.length > 0 && (
                        <>
                          <div style={sectionLabelStyle}>AI Briefings</div>
                          {aiBriefs.map((a) => <AlertRow key={a.id} alert={a} />)}
                        </>
                      )}
                      {anomalies.length > 0 && (
                        <>
                          <div style={sectionLabelStyle}>
                            Anomaly Alerts (statistical)
                            <span style={{ ...badgeStyle, marginLeft: 6, background: "rgba(255, 42, 155, 0.25)", color: "#ff2a9b" }}>
                              {anomalies.length}
                            </span>
                          </div>
                          {anomalies.map((a) => <AlertRow key={a.id} alert={a} />)}
                        </>
                      )}
                    </>
                  );
                })()}
              </>
            )}
          </div>

          <QaSection />
        </>
      )}
    </div>
  );
}

function AlertRow({ alert }: { alert: BriefingResult }) {
  const sevColor = severityColor(alert.severity);
  return (
    <div style={rowStyle}>
      <div style={rowHeaderStyle}>
        <span
          style={{
            ...sevBadgeStyle,
            background: sevColor.bg,
            color: sevColor.fg,
            borderColor: sevColor.fg,
          }}
        >
          {alert.severity.toUpperCase()}
        </span>
        <span style={timeStyle}>{formatTime(alert.timestamp)}</span>
      </div>
      {(() => {
        const clusterMap = buildClusterMap([alert.title, alert.body]);
        return (
          <>
            <div style={titleStyle}>{renderBodyWithCoords(alert.title, clusterMap)}</div>
            <div style={bodyStyle}>{renderBodyWithCoords(alert.body, clusterMap)}</div>
          </>
        );
      })()}
      {alert.affectedRegion && (
        <button
          type="button"
          style={locateButtonStyle}
          onClick={() => alert.affectedRegion && flyToRectangle(alert.affectedRegion)}
        >
          Locate
        </button>
      )}
    </div>
  );
}

// ── Ask the Globe (Q&A) ─────────────────────────────────────────────────────

function QaSection() {
  const messages = useQaStore((s) => s.messages);
  const isLoading = useQaStore((s) => s.isLoading);
  const sendQuery = useQaStore((s) => s.sendQuery);
  const clearChat = useQaStore((s) => s.clearChat);
  const [input, setInput] = useState("");
  const [open, setOpen] = useState(true);
  const historyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (historyRef.current) {
      historyRef.current.scrollTop = historyRef.current.scrollHeight;
    }
  }, [messages, isLoading]);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const q = input.trim();
    if (q.length === 0 || isLoading) return;
    setInput("");
    void sendQuery(q);
  };

  return (
    <div style={qaSectionStyle} onClick={(e) => e.stopPropagation()}>
      <div
        style={qaHeaderStyle}
        onClick={() => setOpen((o) => !o)}
        role="button"
        tabIndex={0}
      >
        <span style={qaHeaderTitleStyle}>Ask the Globe</span>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {messages.length > 0 && (
            <button
              type="button"
              style={qaClearButtonStyle}
              onClick={(e) => {
                e.stopPropagation();
                clearChat();
              }}
              title="Clear chat"
            >
              Clear
            </button>
          )}
          <span style={collapseIconStyle}>{open ? "−" : "+"}</span>
        </div>
      </div>

      {open && (
        <>
          <div ref={historyRef} style={qaHistoryStyle}>
            {messages.length === 0 && !isLoading && (
              <div style={qaEmptyStyle}>
                Ask about the current globe state — e.g. "how many aircraft are over Europe?"
              </div>
            )}
            {messages.map((m) => (
              <QaMessageRow key={m.id} role={m.role} text={m.text} isError={m.isError} />
            ))}
            {isLoading && (
              <div style={qaAssistantMsgStyle}>
                <span style={qaAssistantBubbleStyle}>
                  Thinking<LoadingDots />
                </span>
              </div>
            )}
          </div>

          <form onSubmit={onSubmit} style={qaFormStyle}>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about the current globe state..."
              maxLength={500}
              disabled={isLoading}
              style={qaInputStyle}
            />
            <button
              type="submit"
              disabled={isLoading || input.trim().length === 0}
              style={qaSendButtonStyle}
            >
              Send
            </button>
          </form>
        </>
      )}
    </div>
  );
}

function QaMessageRow({
  role,
  text,
  isError,
}: {
  role: "user" | "assistant";
  text: string;
  isError?: boolean;
}) {
  if (role === "user") {
    return (
      <div style={qaUserMsgStyle}>
        <span style={qaUserBubbleStyle}>{text}</span>
      </div>
    );
  }
  const clusterMap = buildClusterMap([text]);
  return (
    <div style={qaAssistantMsgStyle}>
      <span
        style={{
          ...qaAssistantBubbleStyle,
          ...(isError ? qaErrorBubbleStyle : null),
        }}
      >
        {isError ? text : renderBodyWithCoords(text, clusterMap)}
      </span>
    </div>
  );
}

function LoadingDots() {
  const [n, setN] = useState(1);
  useEffect(() => {
    const id = setInterval(() => setN((v) => (v % 3) + 1), 400);
    return () => clearInterval(id);
  }, []);
  return <span>{".".repeat(n)}</span>;
}

function severityColor(sev: "info" | "warning" | "critical") {
  switch (sev) {
    case "critical":
      return { bg: "rgba(200, 40, 40, 0.2)", fg: "#ff6b6b" };
    case "warning":
      return { bg: "rgba(220, 140, 20, 0.2)", fg: "#ffb347" };
    case "info":
    default:
      return { bg: "rgba(60, 120, 200, 0.2)", fg: "#5fa8ff" };
  }
}

function formatTime(epochMs: number): string {
  const d = new Date(epochMs);
  return d.toTimeString().slice(0, 8);
}

/* ── Styles ── */

const panelStyle: React.CSSProperties = {
  position: "absolute",
  bottom: 10,
  left: 10,
  width: 340,
  maxWidth: "calc(100vw - 20px)",
  background: "rgba(0, 0, 0, 0.75)",
  color: "#e0e0e0",
  borderRadius: 6,
  fontFamily: "monospace",
  fontSize: 12,
  zIndex: 1000,
  backdropFilter: "blur(4px)",
  border: "1px solid rgba(255,255,255,0.2)",
  display: "flex",
  flexDirection: "column",
  overflow: "hidden",
};

const headerStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  padding: "8px 12px",
  cursor: "pointer",
  userSelect: "none",
  borderBottom: "1px solid rgba(255,255,255,0.1)",
};

const headerTitleStyle: React.CSSProperties = {
  fontWeight: "bold",
  fontSize: 13,
  color: "#fff",
  display: "flex",
  alignItems: "center",
};

const badgeStyle: React.CSSProperties = {
  marginLeft: 8,
  background: "rgba(255,255,255,0.15)",
  padding: "1px 6px",
  borderRadius: 8,
  fontSize: 11,
  color: "#ccc",
};

const runningDotStyle: React.CSSProperties = {
  display: "inline-block",
  width: 8,
  height: 8,
  borderRadius: "50%",
  background: "#5fa8ff",
  marginLeft: 8,
};

const collapseIconStyle: React.CSSProperties = {
  color: "#888",
  fontSize: 14,
};

const toolbarStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "flex-end",
  gap: 6,
  padding: "6px 10px",
  borderBottom: "1px solid rgba(255,255,255,0.08)",
};

const runButtonStyle: React.CSSProperties = {
  background: "rgba(60, 120, 200, 0.2)",
  color: "#cfe3ff",
  border: "1px solid rgba(95, 168, 255, 0.5)",
  borderRadius: 3,
  padding: "3px 10px",
  fontFamily: "monospace",
  fontSize: 11,
  cursor: "pointer",
};

const listStyle: React.CSSProperties = {
  overflowY: "auto",
  padding: "4px 0",
};

const emptyStyle: React.CSSProperties = {
  padding: "12px",
  color: "#666",
  fontSize: 11,
  textAlign: "center",
};

const sectionLabelStyle: React.CSSProperties = {
  padding: "6px 12px 2px",
  fontSize: 10,
  fontWeight: "bold",
  color: "#888",
  textTransform: "uppercase",
  letterSpacing: 0.5,
  borderTop: "1px solid rgba(255,255,255,0.08)",
  display: "flex",
  alignItems: "center",
};

const rowStyle: React.CSSProperties = {
  padding: "8px 12px",
  borderBottom: "1px solid rgba(255,255,255,0.06)",
};

const rowHeaderStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  marginBottom: 4,
};

const sevBadgeStyle: React.CSSProperties = {
  fontSize: 10,
  padding: "1px 6px",
  borderRadius: 3,
  border: "1px solid",
  fontWeight: "bold",
};

const timeStyle: React.CSSProperties = {
  fontSize: 10,
  color: "#888",
};

const titleStyle: React.CSSProperties = {
  fontWeight: "bold",
  color: "#fff",
  fontSize: 12,
  marginBottom: 2,
};

const bodyStyle: React.CSSProperties = {
  color: "#bbb",
  fontSize: 11,
  lineHeight: 1.4,
  whiteSpace: "pre-wrap",
};

const locateButtonStyle: React.CSSProperties = {
  marginTop: 6,
  background: "transparent",
  color: "#5fa8ff",
  border: "1px solid rgba(95, 168, 255, 0.4)",
  borderRadius: 3,
  padding: "2px 8px",
  fontFamily: "monospace",
  fontSize: 10,
  cursor: "pointer",
};

/* ── Recording button styles ── */

const recButtonStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 4,
  background: "rgba(255,255,255,0.06)",
  color: "#999",
  border: "1px solid rgba(255,255,255,0.15)",
  borderRadius: 3,
  padding: "3px 10px",
  fontFamily: "monospace",
  fontSize: 11,
  cursor: "pointer",
};

const recButtonActiveStyle: React.CSSProperties = {
  ...recButtonStyle,
  color: "#ff6b6b",
  background: "rgba(200, 40, 40, 0.15)",
  border: "1px solid rgba(255, 80, 80, 0.5)",
};

const recDotStyle: React.CSSProperties = {
  display: "inline-block",
  width: 6,
  height: 6,
  borderRadius: "50%",
  flexShrink: 0,
};

const recTimerStyle: React.CSSProperties = {
  marginLeft: 4,
  fontSize: 10,
  color: "#ccc",
};

/* ── Q&A styles ── */

const qaSectionStyle: React.CSSProperties = {
  borderTop: "1px solid rgba(255,255,255,0.15)",
  display: "flex",
  flexDirection: "column",
};

const qaHeaderStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  padding: "6px 12px",
  cursor: "pointer",
  userSelect: "none",
  background: "rgba(255,255,255,0.03)",
};

const qaHeaderTitleStyle: React.CSSProperties = {
  fontWeight: "bold",
  fontSize: 12,
  color: "#9ccaff",
};

const qaClearButtonStyle: React.CSSProperties = {
  background: "transparent",
  color: "#888",
  border: "1px solid rgba(255,255,255,0.15)",
  borderRadius: 3,
  padding: "1px 6px",
  fontFamily: "monospace",
  fontSize: 10,
  cursor: "pointer",
};

const qaHistoryStyle: React.CSSProperties = {
  maxHeight: 240,
  overflowY: "auto",
  padding: "6px 10px",
  display: "flex",
  flexDirection: "column",
  gap: 6,
};

const qaEmptyStyle: React.CSSProperties = {
  color: "#666",
  fontSize: 11,
  textAlign: "center",
  padding: "6px 0",
};

const qaUserMsgStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "flex-end",
};

const qaUserBubbleStyle: React.CSSProperties = {
  display: "inline-block",
  background: "rgba(95, 168, 255, 0.18)",
  color: "#9ccaff",
  border: "1px solid rgba(95, 168, 255, 0.4)",
  borderRadius: 6,
  padding: "4px 8px",
  fontSize: 11,
  maxWidth: "85%",
  wordBreak: "break-word",
};

const qaAssistantMsgStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "flex-start",
};

const qaAssistantBubbleStyle: React.CSSProperties = {
  display: "inline-block",
  background: "rgba(255,255,255,0.06)",
  color: "#fff",
  border: "1px solid rgba(255,255,255,0.12)",
  borderRadius: 6,
  padding: "4px 8px",
  fontSize: 11,
  maxWidth: "90%",
  lineHeight: 1.4,
  wordBreak: "break-word",
};

const qaErrorBubbleStyle: React.CSSProperties = {
  color: "#ff9a9a",
  background: "rgba(200, 40, 40, 0.12)",
  border: "1px solid rgba(255,107,107,0.4)",
};

const qaFormStyle: React.CSSProperties = {
  display: "flex",
  gap: 6,
  padding: "6px 10px 8px 10px",
  borderTop: "1px solid rgba(255,255,255,0.08)",
};

const qaInputStyle: React.CSSProperties = {
  flex: 1,
  background: "rgba(255,255,255,0.05)",
  color: "#e0e0e0",
  border: "1px solid rgba(255,255,255,0.2)",
  borderRadius: 3,
  padding: "4px 6px",
  fontFamily: "monospace",
  fontSize: 11,
  outline: "none",
};

const qaSendButtonStyle: React.CSSProperties = {
  background: "rgba(60, 120, 200, 0.25)",
  color: "#cfe3ff",
  border: "1px solid rgba(95, 168, 255, 0.5)",
  borderRadius: 3,
  padding: "3px 10px",
  fontFamily: "monospace",
  fontSize: 11,
  cursor: "pointer",
};
