import { entityStore } from "../stores/entityStore";
import { useAlertStore } from "../stores/alertStore";
import { useQaStore } from "../stores/qaStore";
import type { BriefingResult } from "../analysis/types";
import type { QaMessage } from "../stores/qaStore";
import type { LayerId } from "../types/entities";

export interface SessionSnapshot {
  timestamp: number;
  layerCounts: Record<string, number>;
  totalEntities: number;
  anomalyCount: number;
}

export interface RecordedSession {
  id: string;
  startedAt: number;
  endedAt: number;
  alerts: BriefingResult[];
  qaMessages: QaMessage[];
  snapshots: SessionSnapshot[];
}

// ── Module-level state ──────────────────────────────────────────────────────

let recording = false;
let startedAt = 0;
let snapshots: SessionSnapshot[] = [];
let alerts: BriefingResult[] = [];
let qaMessages: QaMessage[] = [];

let snapshotInterval: ReturnType<typeof setInterval> | null = null;
let unsubAlert: (() => void) | null = null;
let unsubQa: (() => void) | null = null;

// ── Helpers ─────────────────────────────────────────────────────────────────

function takeSnapshot(): SessionSnapshot {
  const positions = entityStore.getState().positions;
  const layerCounts: Record<string, number> = {};
  let anomalyCount = 0;

  for (const pos of positions.values()) {
    layerCounts[pos.layerId] = (layerCounts[pos.layerId] ?? 0) + 1;
    if (pos.classification === "anomaly") anomalyCount++;
  }

  return {
    timestamp: Date.now(),
    layerCounts,
    totalEntities: positions.size,
    anomalyCount,
  };
}

function makeSessionId(): string {
  return `session-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

// ── Public API ──────────────────────────────────────────────────────────────

export function startRecording(): void {
  if (recording) return;

  recording = true;
  startedAt = Date.now();
  snapshots = [];
  alerts = [];
  qaMessages = [];

  // Take an initial snapshot immediately
  snapshots.push(takeSnapshot());

  // Periodic snapshots every 60s
  snapshotInterval = setInterval(() => {
    snapshots.push(takeSnapshot());
  }, 60_000);

  // Subscribe to alert store — capture new alerts during recording
  let lastAlertCount = useAlertStore.getState().alerts.length;
  unsubAlert = useAlertStore.subscribe((state) => {
    if (state.alerts.length > lastAlertCount) {
      // New alerts are prepended (newest first), so grab the diff from the front
      const newCount = state.alerts.length - lastAlertCount;
      for (let i = 0; i < newCount; i++) {
        alerts.push(state.alerts[i]);
      }
    }
    lastAlertCount = state.alerts.length;
  });

  // Subscribe to Q&A store — capture new messages during recording
  let lastMsgCount = useQaStore.getState().messages.length;
  unsubQa = useQaStore.subscribe((state) => {
    if (state.messages.length > lastMsgCount) {
      for (let i = lastMsgCount; i < state.messages.length; i++) {
        qaMessages.push(state.messages[i]);
      }
    }
    lastMsgCount = state.messages.length;
  });
}

export function stopRecording(): RecordedSession {
  if (!recording) {
    return {
      id: makeSessionId(),
      startedAt: 0,
      endedAt: 0,
      alerts: [],
      qaMessages: [],
      snapshots: [],
    };
  }

  // Take a final snapshot
  snapshots.push(takeSnapshot());

  // Clean up
  if (snapshotInterval != null) {
    clearInterval(snapshotInterval);
    snapshotInterval = null;
  }
  if (unsubAlert) {
    unsubAlert();
    unsubAlert = null;
  }
  if (unsubQa) {
    unsubQa();
    unsubQa = null;
  }

  recording = false;

  const session: RecordedSession = {
    id: makeSessionId(),
    startedAt,
    endedAt: Date.now(),
    alerts: [...alerts],
    qaMessages: [...qaMessages],
    snapshots: [...snapshots],
  };

  return session;
}

export function isRecording(): boolean {
  return recording;
}

export function getRecordingDuration(): number {
  if (!recording) return 0;
  return Date.now() - startedAt;
}
