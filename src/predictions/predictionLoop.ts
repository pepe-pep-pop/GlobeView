import { entityStore } from "../stores/entityStore";
import { useUiStore } from "../stores/uiStore";
import type { EntityPosition } from "../types/entities";
import type { PredictionResult } from "./engine";
import { predictionRegistry } from "./registry";

const PREDICTION_INTERVAL_MS = 5_000;
const PREDICTION_ID_PREFIX = "pred:";

let intervalId: ReturnType<typeof setInterval> | null = null;

/**
 * Post-tick hooks — run on the same 5s cadence after all prediction engines
 * finish. Used by the statistical anomaly engine so it doesn't need its own
 * interval. Hooks receive the current positions map (includes both observed
 * and predicted entities; consumers should filter as needed).
 */
type PostTickHook = (positions: Map<string, EntityPosition>, now: number) => void;
const postTickHooks: PostTickHook[] = [];

export function registerPostTickHook(fn: PostTickHook): void {
  if (!postTickHooks.includes(fn)) postTickHooks.push(fn);
}

export function unregisterPostTickHook(fn: PostTickHook): void {
  const i = postTickHooks.indexOf(fn);
  if (i >= 0) postTickHooks.splice(i, 1);
}

/** Set of prediction IDs currently in the entity store */
let activePredictionIds = new Set<string>();

/** Metadata for active predictions, keyed by entity ID */
export interface PredictionMeta {
  engineId: string;
  confidence: number;
  horizonMs: number;
  generatedAt: number;
  expiresAt: number;
  uncertaintyRadius?: number;
}

const predictionMeta = new Map<string, PredictionMeta>();

/** Get the count of active predictions */
export function getActivePredictionCount(): number {
  return activePredictionIds.size;
}

/** Get metadata for a prediction by entity ID */
export function getPredictionMeta(id: string): PredictionMeta | undefined {
  return predictionMeta.get(id);
}

function isPredictionId(id: string): boolean {
  return id.startsWith(PREDICTION_ID_PREFIX);
}

function runPredictionCycle(): void {
  const now = Date.now();
  const predictionsEnabled = useUiStore.getState().predictions;

  // Handle the disabled path but still fall through to post-tick hooks so
  // the anomaly engine keeps running independently of prediction toggle.
  if (!predictionsEnabled) {
    if (activePredictionIds.size > 0) {
      entityStore.getState().removeByIds([...activePredictionIds]);
      activePredictionIds.clear();
      predictionMeta.clear();
    }
    runPostTickHooks(now);
    return;
  }

  const state = entityStore.getState();
  const positions = state.positions;

  // Collect observed (non-predicted) positions
  const observed: EntityPosition[] = [];
  for (const [id, pos] of positions) {
    if (!isPredictionId(id) && pos.classification !== "predicted") {
      observed.push(pos);
    }
  }

  // Remove stale predictions (past their horizon)
  const staleIds: string[] = [];
  for (const id of activePredictionIds) {
    const meta = predictionMeta.get(id);
    if (meta && now >= meta.expiresAt) {
      staleIds.push(id);
      predictionMeta.delete(id);
    }
  }

  // Collect all new predictions from all engines
  const allResults: PredictionResult[] = [];
  const engines = predictionRegistry.getAll();

  for (const engine of engines) {
    // Filter observed positions to only those matching engine's target layers
    const relevantObserved = observed.filter((p) =>
      engine.targetLayers.includes(p.layerId),
    );

    if (relevantObserved.length === 0) continue;

    try {
      const results = engine.predict(relevantObserved);
      allResults.push(...results);
    } catch (err) {
      console.error(
        `[predictions] engine "${engine.id}" threw during predict():`,
        err,
      );
    }
  }

  // Build new prediction positions and metadata
  const newPredictionIds = new Set<string>();
  const newPositions: EntityPosition[] = [];

  for (const result of allResults) {
    const id = result.position.id;
    newPredictionIds.add(id);
    newPositions.push(result.position);
    predictionMeta.set(id, {
      engineId: result.engineId,
      confidence: result.confidence,
      horizonMs: result.horizonMs,
      generatedAt: now,
      expiresAt: now + result.horizonMs,
      uncertaintyRadius: result.uncertaintyRadius,
    });
  }

  // Determine which old prediction IDs are no longer generated
  const removedIds: string[] = [...staleIds];
  for (const id of activePredictionIds) {
    if (!newPredictionIds.has(id) && !staleIds.includes(id)) {
      removedIds.push(id);
      predictionMeta.delete(id);
    }
  }

  // Apply changes to entity store
  if (removedIds.length > 0) {
    state.removeByIds(removedIds);
  }
  if (newPositions.length > 0) {
    state.updateBatch(newPositions);
  }

  activePredictionIds = newPredictionIds;

  runPostTickHooks(now);
}

/** Runs registered post-tick hooks with the latest entity store snapshot. */
function runPostTickHooks(now: number): void {
  if (postTickHooks.length === 0) return;
  const latest = entityStore.getState().positions;
  for (const hook of postTickHooks) {
    try {
      hook(latest, now);
    } catch (err) {
      console.error("[predictions] post-tick hook threw:", err);
    }
  }
}

/** Start the periodic prediction loop. */
export function startPredictionLoop(): void {
  if (intervalId !== null) return;
  console.log("[predictions] starting prediction loop");
  // Run immediately, then every interval
  runPredictionCycle();
  intervalId = setInterval(runPredictionCycle, PREDICTION_INTERVAL_MS);
}

/** Stop the prediction loop and clean up predictions from the store. */
export function stopPredictionLoop(): void {
  if (intervalId !== null) {
    clearInterval(intervalId);
    intervalId = null;
  }
  // Remove all prediction entities
  if (activePredictionIds.size > 0) {
    entityStore.getState().removeByIds([...activePredictionIds]);
    activePredictionIds.clear();
    predictionMeta.clear();
  }
  console.log("[predictions] stopped prediction loop");
}
