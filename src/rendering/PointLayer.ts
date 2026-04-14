import {
  PointPrimitiveCollection,
  Cartesian3,
  type Scene,
  type PointPrimitive,
} from "cesium";
import type { EntityPosition } from "../types/entities";
import { colorForEntity, pointSizeForEntity } from "./predictionStyles";
import { type ViewBounds, isInView } from "./viewportCull";

/** Entities not updated for this long are pruned from internal maps. */
const STALE_THRESHOLD_MS = 120_000; // 2 minutes

/**
 * Renders entities as simple colored dots.
 * Used at high altitude (>500 km). Handles millions of points.
 */
export class PointLayer {
  private collection: PointPrimitiveCollection;
  private pointMap = new Map<string, PointPrimitive>();
  private lastTimestamp = new Map<string, number>();
  /** Reusable set to track IDs seen in the current frame (avoids GC). */
  private _seen = new Set<string>();
  /** Track last update time for staleness pruning. */
  private lastUpdateTime = new Map<string, number>();
  private _lastPruneTime = 0;
  private scene: Scene;
  visible = true;

  constructor(scene: Scene) {
    this.scene = scene;
    this.collection = new PointPrimitiveCollection();
    scene.primitives.add(this.collection);
  }

  update(positions: Map<string, EntityPosition>, viewBounds: ViewBounds | null): void {
    if (!this.visible) return;

    const seen = this._seen;
    seen.clear();
    const now = performance.now();

    for (const [id, pos] of positions) {
      // Viewport culling: skip entities outside the visible area
      // Never cull satellites — they orbit the entire globe
      if (viewBounds && pos.layerId !== "satellites" && !isInView(pos.lat, pos.lon, viewBounds)) {
        const existing = this.pointMap.get(id);
        if (existing) existing.show = false;
        continue;
      }

      seen.add(id);

      const existing = this.pointMap.get(id);
      if (existing) {
        // Unhide if it was hidden by culling
        if (!existing.show) existing.show = true;
        // Skip if unchanged (timestamp-based skip optimization)
        if (this.lastTimestamp.get(id) === pos.timestamp) continue;
        existing.position = Cartesian3.fromDegrees(pos.lon, pos.lat, pos.alt);
        existing.color = colorForEntity(pos.layerId, pos.classification);
        existing.pixelSize = pointSizeForEntity(pos.layerId, pos.classification);
      } else {
        const point = this.collection.add({
          position: Cartesian3.fromDegrees(pos.lon, pos.lat, pos.alt),
          color: colorForEntity(pos.layerId, pos.classification),
          pixelSize: pointSizeForEntity(pos.layerId, pos.classification),
        });
        this.pointMap.set(id, point);
      }
      this.lastTimestamp.set(id, pos.timestamp);
      this.lastUpdateTime.set(id, now);
    }

    // Remove points no longer in the positions map
    for (const [id, point] of this.pointMap) {
      if (!seen.has(id)) {
        // If it's off-screen we already hid it, but if it's gone from positions entirely, remove it
        if (!positions.has(id)) {
          this.collection.remove(point);
          this.pointMap.delete(id);
          this.lastTimestamp.delete(id);
          this.lastUpdateTime.delete(id);
        }
      }
    }

    // Periodic stale entity pruning (every 30 seconds)
    if (now - this._lastPruneTime > 30_000) {
      this._lastPruneTime = now;
      this._pruneStale(now);
    }
  }

  /** Remove entities that haven't been updated in STALE_THRESHOLD_MS. */
  private _pruneStale(now: number): void {
    for (const [id, lastTime] of this.lastUpdateTime) {
      if (now - lastTime > STALE_THRESHOLD_MS) {
        const point = this.pointMap.get(id);
        if (point) this.collection.remove(point);
        this.pointMap.delete(id);
        this.lastTimestamp.delete(id);
        this.lastUpdateTime.delete(id);
      }
    }
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.collection.show = visible;
  }

  clear(): void {
    this.collection.removeAll();
    this.pointMap.clear();
    this.lastTimestamp.clear();
    this.lastUpdateTime.clear();
    this._seen.clear();
  }

  destroy(): void {
    this.scene.primitives.remove(this.collection);
    this.pointMap.clear();
    this.lastTimestamp.clear();
    this.lastUpdateTime.clear();
  }
}
