import { entityStore } from "../stores/entityStore";
import { useAlertStore } from "../stores/alertStore";
import type { EntityPosition } from "../types/entities";
import type { BriefingResult } from "./types";

/** 5 min cadence. */
const BRIEFING_INTERVAL_MS = 5 * 60 * 1000;
/** Initial delay after start, so feeds have time to populate. */
const WARMUP_DELAY_MS = 10 * 1000;
/** Rate-limit floor — never run more than once per this window. */
const MIN_RUN_INTERVAL_MS = 4 * 60 * 1000;
/** Skip briefings until at least this many positions are loaded. */
const MIN_POSITIONS = 50;

let worker: Worker | null = null;
let intervalId: ReturnType<typeof setInterval> | null = null;
let warmupTimeoutId: ReturnType<typeof setTimeout> | null = null;

type WorkerOut =
  | { type: "result"; result: BriefingResult }
  | { type: "error"; message: string };

function handleWorkerMessage(e: MessageEvent<WorkerOut>): void {
  const msg = e.data;
  if (msg.type === "result") {
    useAlertStore.getState().addAlert(msg.result);
  } else if (msg.type === "error") {
    console.warn("[analysis] worker error:", msg.message);
    // Surface a faded "unavailable" alert so the user sees the loop is alive
    const fallback: BriefingResult = {
      id: `error-${Date.now()}`,
      engineId: "briefing-v1",
      timestamp: Date.now(),
      severity: "info",
      title: "Analysis unavailable",
      body: `LLM provider error — will retry next cycle (${msg.message})`,
      affectedLayerIds: [],
    };
    useAlertStore.getState().addAlert(fallback);
  }
  useAlertStore.getState().setRunning(false);
}

function runTick(force = false): void {
  const state = useAlertStore.getState();
  const now = Date.now();

  // Rate-limit even manual triggers
  if (!force && state.lastRunAt != null && now - state.lastRunAt < MIN_RUN_INTERVAL_MS) {
    console.log("[analysis] skipping tick — rate-limited");
    return;
  }
  if (force && state.lastRunAt != null && now - state.lastRunAt < MIN_RUN_INTERVAL_MS) {
    console.log("[analysis] manual trigger rate-limited, next slot in",
      Math.round((MIN_RUN_INTERVAL_MS - (now - state.lastRunAt)) / 1000), "s");
    return;
  }

  const positions = entityStore.getState().positions;
  if (positions.size < MIN_POSITIONS) {
    console.log(`[analysis] warmup: ${positions.size} < ${MIN_POSITIONS} positions, skipping`);
    return;
  }

  if (!worker) {
    console.warn("[analysis] worker not initialized");
    return;
  }

  // Snapshot map → array for structured-clone transfer
  const snapshot: EntityPosition[] = [];
  for (const p of positions.values()) snapshot.push(p);

  state.setRunning(true);
  state.setLastRun(now);
  worker.postMessage({ type: "run", positions: snapshot });
}

export function startAnalysisLoop(): void {
  if (worker) return;

  worker = new Worker(new URL("./analysisWorker.ts", import.meta.url), {
    type: "module",
  });
  worker.onmessage = handleWorkerMessage;
  worker.onerror = (e) => {
    console.error("[analysis] worker fatal error:", e.message);
    useAlertStore.getState().setRunning(false);
  };

  // First run after warmup delay, then every BRIEFING_INTERVAL_MS
  warmupTimeoutId = setTimeout(() => {
    runTick();
    intervalId = setInterval(() => runTick(), BRIEFING_INTERVAL_MS);
  }, WARMUP_DELAY_MS);

  console.log("[analysis] loop started");
}

export function stopAnalysisLoop(): void {
  if (warmupTimeoutId != null) {
    clearTimeout(warmupTimeoutId);
    warmupTimeoutId = null;
  }
  if (intervalId != null) {
    clearInterval(intervalId);
    intervalId = null;
  }
  if (worker) {
    worker.terminate();
    worker = null;
  }
  useAlertStore.getState().setRunning(false);
}

/** Manual trigger for the "Run now" button. Still respects the 4-min floor. */
export function triggerAnalysisNow(): void {
  runTick(true);
}
