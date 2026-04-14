import type { EntityPosition } from "../types/entities";

/**
 * Statistical Anomaly Engine.
 *
 * Maintains a rolling per-entity window of recent speed/heading samples and
 * flags entities whose current sample deviates by > 3 sigma from the window
 * mean. Also flags aircraft whose vertical rate spikes above a fixed threshold.
 *
 * This engine does NOT create new entities — it produces "flag" records that
 * are applied by mutating the `classification` field of the existing observed
 * entity to `"anomaly"`. Un-flagging reverts the classification to `"observed"`.
 *
 * Pure stats. Zero LLM cost.
 */

export type AnomalyReason =
  | "speed_deviation"
  | "heading_deviation"
  | "vertical_rate_spike";

export interface AnomalyFlag {
  entityId: string;
  reason: AnomalyReason;
  /** How many sigma away from the window mean (NaN for reasons without a window). */
  zScore: number;
  currentValue: number;
  windowMean: number;
  timestamp: number;
  /** Centroid lat/lon at time of flag, used for clustering/alerting. */
  lat: number;
  lon: number;
  layerId: string;
}

interface EntityWindow {
  speeds: number[];
  headings: number[];
  lastUpdate: number;
}

/** How many samples to keep per entity (~60s at 5s cadence). */
const WINDOW_SIZE = 12;
/** Minimum samples required before we trust statistics. */
const MIN_WINDOW = 6;
/** Sigma threshold for flagging. */
const Z_THRESHOLD = 3;
/** Vertical-rate spike threshold: 2000 ft/min in m/s. */
const VERTICAL_RATE_SPIKE_MS = 2000 * 0.00508; // ≈ 10.16 m/s
/** Entities with no updates for this long are pruned from the window map. */
const STALE_WINDOW_MS = 5 * 60_000;
/** How long to keep recent-anomaly entries around for getRecentAnomalies(). */
const RECENT_ANOMALY_RETENTION_MS = 15 * 60_000;
/** Layers this engine operates on. */
const TARGET_LAYERS = new Set(["aircraft", "maritime"]);

function mean(arr: number[]): number {
  let s = 0;
  for (const v of arr) s += v;
  return arr.length > 0 ? s / arr.length : 0;
}

function stddev(arr: number[], m: number): number {
  if (arr.length === 0) return 0;
  let variance = 0;
  for (const v of arr) variance += (v - m) * (v - m);
  variance /= arr.length;
  return Math.sqrt(variance);
}

/**
 * Handles heading being a circular quantity on [0, 360). We compute the
 * smallest signed angular difference before feeding it into stddev logic so
 * 359° and 1° aren't treated as 358° apart.
 */
function headingDelta(a: number, b: number): number {
  let d = a - b;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}

export class StatAnomalyEngine {
  readonly id = "stat-anomaly-v1";
  readonly name = "Statistical Anomaly Detector";
  readonly version = "1.0.0";

  private windows = new Map<string, EntityWindow>();
  private flaggedIds = new Set<string>();
  private recentAnomalies: AnomalyFlag[] = [];

  /** Returns the set of entity IDs currently flagged as anomalous. */
  getFlaggedIds(): Set<string> {
    return this.flaggedIds;
  }

  /** Returns anomaly flags recorded at or after `sinceMs` epoch time. */
  getRecentAnomalies(sinceMs: number): AnomalyFlag[] {
    return this.recentAnomalies.filter((a) => a.timestamp >= sinceMs);
  }

  /**
   * Process one tick of positions.
   *
   * @returns an object describing which IDs need to be (re)classified as
   *   "anomaly" and which need to be reverted to "observed" this tick, plus
   *   the fresh flags from this tick (for the alert publisher).
   */
  tick(
    positions: Map<string, EntityPosition>,
    now: number = Date.now(),
  ): {
    toFlag: string[];
    toUnflag: string[];
    freshFlags: AnomalyFlag[];
  } {
    const freshFlags: AnomalyFlag[] = [];
    const nextFlagged = new Set<string>();

    for (const pos of positions.values()) {
      if (!TARGET_LAYERS.has(pos.layerId)) continue;
      if (pos.classification === "predicted") continue;
      if (!Number.isFinite(pos.lat) || !Number.isFinite(pos.lon)) continue;

      const hasSpeed = typeof pos.speed === "number" && Number.isFinite(pos.speed);
      const hasHeading =
        typeof pos.heading === "number" && Number.isFinite(pos.heading);
      if (!hasSpeed && !hasHeading) continue;

      let win = this.windows.get(pos.id);
      if (!win) {
        win = { speeds: [], headings: [], lastUpdate: now };
        this.windows.set(pos.id, win);
      }

      // Capture PRIOR window stats before we append the new sample — the
      // current value should be tested against past behaviour, not itself.
      const prevSpeedMean = mean(win.speeds);
      const prevSpeedSigma = stddev(win.speeds, prevSpeedMean);
      const prevHeadingMean = mean(win.headings);
      const prevHeadingSamples = win.headings.slice();
      const prevWindowSize = Math.min(win.speeds.length, win.headings.length);

      // Append new samples (bounded).
      if (hasSpeed) {
        win.speeds.push(pos.speed as number);
        if (win.speeds.length > WINDOW_SIZE) win.speeds.shift();
      }
      if (hasHeading) {
        win.headings.push(pos.heading as number);
        if (win.headings.length > WINDOW_SIZE) win.headings.shift();
      }
      win.lastUpdate = now;

      let flaggedThisEntity = false;

      // Speed deviation
      if (
        hasSpeed &&
        win.speeds.length >= MIN_WINDOW &&
        prevSpeedSigma > 0
      ) {
        const z = (pos.speed! - prevSpeedMean) / prevSpeedSigma;
        if (Math.abs(z) > Z_THRESHOLD) {
          const flag: AnomalyFlag = {
            entityId: pos.id,
            reason: "speed_deviation",
            zScore: z,
            currentValue: pos.speed!,
            windowMean: prevSpeedMean,
            timestamp: now,
            lat: pos.lat,
            lon: pos.lon,
            layerId: pos.layerId,
          };
          freshFlags.push(flag);
          flaggedThisEntity = true;
        }
      }

      // Heading deviation (circular). Build a signed-delta series relative to
      // the prior mean, then compute stddev of those deltas and compare the
      // current delta.
      if (
        hasHeading &&
        prevWindowSize >= MIN_WINDOW
      ) {
        const deltas = prevHeadingSamples.map((h) =>
          headingDelta(h, prevHeadingMean),
        );
        const dMean = mean(deltas);
        const dSigma = stddev(deltas, dMean);
        const currentDelta = headingDelta(pos.heading!, prevHeadingMean);
        if (dSigma > 0) {
          const z = (currentDelta - dMean) / dSigma;
          if (Math.abs(z) > Z_THRESHOLD) {
            const flag: AnomalyFlag = {
              entityId: pos.id,
              reason: "heading_deviation",
              zScore: z,
              currentValue: pos.heading!,
              windowMean: prevHeadingMean,
              timestamp: now,
              lat: pos.lat,
              lon: pos.lon,
              layerId: pos.layerId,
            };
            freshFlags.push(flag);
            flaggedThisEntity = true;
          }
        }
      }

      // Vertical rate spike (aircraft only).
      if (
        pos.layerId === "aircraft" &&
        typeof pos.verticalRate === "number" &&
        Number.isFinite(pos.verticalRate) &&
        Math.abs(pos.verticalRate) > VERTICAL_RATE_SPIKE_MS
      ) {
        const flag: AnomalyFlag = {
          entityId: pos.id,
          reason: "vertical_rate_spike",
          zScore: Number.NaN,
          currentValue: pos.verticalRate,
          windowMean: 0,
          timestamp: now,
          lat: pos.lat,
          lon: pos.lon,
          layerId: pos.layerId,
        };
        freshFlags.push(flag);
        flaggedThisEntity = true;
      }

      if (flaggedThisEntity) {
        nextFlagged.add(pos.id);
      }
    }

    // Prune stale windows (entities that haven't updated in > STALE_WINDOW_MS).
    for (const [id, win] of this.windows) {
      if (now - win.lastUpdate > STALE_WINDOW_MS) {
        this.windows.delete(id);
      }
    }

    // Compute flag/unflag deltas.
    const toFlag: string[] = [];
    const toUnflag: string[] = [];
    for (const id of nextFlagged) {
      if (!this.flaggedIds.has(id)) toFlag.push(id);
    }
    for (const id of this.flaggedIds) {
      if (!nextFlagged.has(id)) toUnflag.push(id);
    }

    this.flaggedIds = nextFlagged;

    // Retain fresh flags in the recent-anomalies buffer and prune old.
    if (freshFlags.length > 0) {
      this.recentAnomalies.push(...freshFlags);
    }
    const cutoff = now - RECENT_ANOMALY_RETENTION_MS;
    if (
      this.recentAnomalies.length > 0 &&
      this.recentAnomalies[0].timestamp < cutoff
    ) {
      this.recentAnomalies = this.recentAnomalies.filter(
        (a) => a.timestamp >= cutoff,
      );
    }

    return { toFlag, toUnflag, freshFlags };
  }

  reset(): void {
    this.windows.clear();
    this.flaggedIds.clear();
    this.recentAnomalies = [];
  }
}

/** Singleton instance used by the anomaly loop and alert publisher. */
export const statAnomalyEngine = new StatAnomalyEngine();
