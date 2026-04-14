import {
  BillboardCollection,
  Cartesian3,
  HorizontalOrigin,
  VerticalOrigin,
  type Scene,
  type Billboard,
} from "cesium";
import type { EntityPosition } from "../types/entities";
import { colorForEntity } from "./predictionStyles";
import { type ViewBounds, isInView } from "./viewportCull";

/** Entities not updated for this long are pruned from internal maps. */
const STALE_THRESHOLD_MS = 120_000; // 2 minutes

/**
 * Renders entities as small billboards with icons.
 * Used at mid altitude (50–500 km). Handles 50K+ entities.
 */
export class BillboardLayer {
  private collection: BillboardCollection;
  private billboardMap = new Map<string, Billboard>();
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
    this.collection = new BillboardCollection({ scene });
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
        const existing = this.billboardMap.get(id);
        if (existing) existing.show = false;
        continue;
      }

      seen.add(id);

      const existing = this.billboardMap.get(id);
      if (existing) {
        // Unhide if it was hidden by culling
        if (!existing.show) existing.show = true;
        // Skip if unchanged (timestamp-based skip optimization)
        if (this.lastTimestamp.get(id) === pos.timestamp) continue;
        existing.position = Cartesian3.fromDegrees(pos.lon, pos.lat, pos.alt);
        existing.color = colorForEntity(pos.layerId, pos.classification);
      } else {
        const bb = this.collection.add({
          position: Cartesian3.fromDegrees(pos.lon, pos.lat, pos.alt),
          color: colorForEntity(pos.layerId, pos.classification),
          image: createDotCanvas(),
          scale: pos.layerId === "satellites" ? 0.6 : 0.8,
          horizontalOrigin: HorizontalOrigin.CENTER,
          verticalOrigin: VerticalOrigin.CENTER,
        });
        this.billboardMap.set(id, bb);
      }
      this.lastTimestamp.set(id, pos.timestamp);
      this.lastUpdateTime.set(id, now);
    }

    // Remove billboards no longer in the positions map
    for (const [id, bb] of this.billboardMap) {
      if (!seen.has(id)) {
        if (!positions.has(id)) {
          this.collection.remove(bb);
          this.billboardMap.delete(id);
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
        const bb = this.billboardMap.get(id);
        if (bb) this.collection.remove(bb);
        this.billboardMap.delete(id);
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
    this.billboardMap.clear();
    this.lastTimestamp.clear();
    this.lastUpdateTime.clear();
    this._seen.clear();
  }

  destroy(): void {
    this.scene.primitives.remove(this.collection);
    this.billboardMap.clear();
    this.lastTimestamp.clear();
    this.lastUpdateTime.clear();
  }
}

let cachedCanvas: HTMLCanvasElement | null = null;

function createDotCanvas(): HTMLCanvasElement {
  if (cachedCanvas) return cachedCanvas;
  const size = 16;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
  ctx.fillStyle = "white";
  ctx.fill();
  cachedCanvas = canvas;
  return canvas;
}
