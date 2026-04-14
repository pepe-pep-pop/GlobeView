import type { EntityPosition } from "../types/entities";
import { entityStore } from "../stores/entityStore";
import { useUiStore } from "../stores/uiStore";
import {
  registerPostTickHook,
  unregisterPostTickHook,
} from "../predictions/predictionLoop";
import { statAnomalyEngine } from "./statAnomalyEngine";
import { publishAnomalyAlerts } from "./anomalyAlertPublisher";

/**
 * Post-tick hook: run the stat anomaly engine on the latest positions, apply
 * flag/unflag classification changes to the entity store, and publish cluster
 * alerts.
 */
function anomalyTick(
  positions: Map<string, EntityPosition>,
  now: number,
): void {
  // Respect the UI toggle.
  const enabled = useUiStore.getState().anomalyEngineEnabled;
  if (!enabled) {
    // If we were previously flagging, revert any remaining flagged IDs.
    const prev = statAnomalyEngine.getFlaggedIds();
    if (prev.size > 0) {
      entityStore.getState().setClassification([...prev], "observed");
      statAnomalyEngine.reset();
    }
    return;
  }

  const { toFlag, toUnflag, freshFlags } = statAnomalyEngine.tick(
    positions,
    now,
  );

  if (toUnflag.length > 0) {
    entityStore.getState().setClassification(toUnflag, "observed");
  }
  if (toFlag.length > 0) {
    entityStore.getState().setClassification(toFlag, "anomaly");
  }

  if (freshFlags.length > 0) {
    publishAnomalyAlerts(freshFlags);
  }
}

/** Register the anomaly engine hook on the shared prediction loop. */
export function initStatAnomalyEngine(): void {
  registerPostTickHook(anomalyTick);
  console.log("[anomaly] stat anomaly engine initialized");
}

/** Unregister the hook and revert any lingering anomaly classifications. */
export function destroyStatAnomalyEngine(): void {
  unregisterPostTickHook(anomalyTick);
  const flagged = statAnomalyEngine.getFlaggedIds();
  if (flagged.size > 0) {
    entityStore.getState().setClassification([...flagged], "observed");
  }
  statAnomalyEngine.reset();
  console.log("[anomaly] stat anomaly engine destroyed");
}
