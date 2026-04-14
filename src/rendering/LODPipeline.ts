import type { Viewer } from "cesium";
import type { EntityPosition, LayerId } from "../types/entities";
import { PointLayer } from "./PointLayer";
import { BillboardLayer } from "./BillboardLayer";
import { EntityLayer } from "./EntityLayer";
import { computeViewBounds } from "./viewportCull";
import { useUiStore, type EntityFilters } from "../stores/uiStore";

/** Camera altitude thresholds in meters. */
const HIGH_ALT = 500_000; // >500 km → points
const MID_ALT = 50_000; // 50–500 km → billboards

type LODTier = "points" | "billboards" | "entities";

/**
 * Manages three rendering tiers and switches between them
 * based on camera altitude for optimal performance.
 */
export class LODPipeline {
  private viewer: Viewer;
  private pointLayer: PointLayer;
  private billboardLayer: BillboardLayer;
  private entityLayer: EntityLayer;
  private currentTier: LODTier = "points";
  private disabledLayers = new Set<LayerId>();
  private _filteredCache: Map<string, EntityPosition> | null = null;
  private entityFilters: EntityFilters;
  private _unsubFilters: (() => void) | null = null;

  constructor(viewer: Viewer) {
    this.viewer = viewer;
    this.pointLayer = new PointLayer(viewer.scene);
    this.billboardLayer = new BillboardLayer(viewer.scene);
    this.entityLayer = new EntityLayer(viewer);

    // Start with only points visible
    this.billboardLayer.setVisible(false);
    this.entityLayer.setVisible(false);

    // Seed from current uiStore state and subscribe to filter changes.
    this.entityFilters = useUiStore.getState().entityFilters;
    this._unsubFilters = useUiStore.subscribe((state, prev) => {
      if (state.entityFilters !== prev.entityFilters) {
        this.entityFilters = state.entityFilters;
        this.viewer.scene.requestRender();
      }
    });
  }

  /** Called by the render loop with the latest entity positions. */
  update(positions: Map<string, EntityPosition>): void {
    const tier = this.getTier();

    // Filter out disabled layers + apply altitude/speed range filters.
    // Reuse the same map to avoid per-frame allocation.
    const ef = this.entityFilters;
    const hasRangeFilter =
      ef.altitudeMin !== null ||
      ef.altitudeMax !== null ||
      ef.speedMin !== null ||
      ef.speedMax !== null;

    let filtered: Map<string, EntityPosition>;
    if (this.disabledLayers.size > 0 || hasRangeFilter) {
      if (!this._filteredCache) this._filteredCache = new Map();
      const fc = this._filteredCache;
      fc.clear();
      const altMin = ef.altitudeMin;
      const altMax = ef.altitudeMax;
      const spdMin = ef.speedMin;
      const spdMax = ef.speedMax;
      for (const [id, p] of positions) {
        if (this.disabledLayers.has(p.layerId)) continue;
        if (altMin !== null && p.alt < altMin) continue;
        if (altMax !== null && p.alt > altMax) continue;
        if (spdMin !== null) {
          // Entities without a speed field are excluded when a min is set.
          if (p.speed == null || p.speed < spdMin) continue;
        }
        if (spdMax !== null && p.speed != null && p.speed > spdMax) continue;
        fc.set(id, p);
      }
      filtered = fc;
    } else {
      filtered = positions;
    }

    // Switch tier if needed
    if (tier !== this.currentTier) {
      this.transitionTo(tier);
    }

    // Compute viewport bounds once, reused by the active layer
    const viewBounds = computeViewBounds(this.viewer.camera);

    // Update the active tier
    // Points tier (>500km): no culling needed, you see the whole globe
    // Billboards tier (50-500km): cull off-screen entities
    // Entities tier (<50km): has its own viewport culling
    switch (this.currentTier) {
      case "points":
        this.pointLayer.update(filtered, null);
        break;
      case "billboards":
        this.billboardLayer.update(filtered, viewBounds);
        break;
      case "entities":
        this.entityLayer.update(filtered);
        break;
    }

    this.viewer.scene.requestRender();
  }

  /** Set layer visibility (driven by UI toggles). */
  setLayerEnabled(layerId: LayerId, enabled: boolean): void {
    if (enabled) {
      this.disabledLayers.delete(layerId);
    } else {
      this.disabledLayers.add(layerId);
    }
  }

  destroy(): void {
    if (this._unsubFilters) {
      this._unsubFilters();
      this._unsubFilters = null;
    }
    this.pointLayer.destroy();
    this.billboardLayer.destroy();
    this.entityLayer.destroy();
  }

  private getTier(): LODTier {
    const alt = this.viewer.camera.positionCartographic.height;
    if (alt > HIGH_ALT) return "points";
    if (alt > MID_ALT) return "billboards";
    return "entities";
  }

  private transitionTo(tier: LODTier): void {
    // Clear previous tier
    switch (this.currentTier) {
      case "points":
        this.pointLayer.clear();
        this.pointLayer.setVisible(false);
        break;
      case "billboards":
        this.billboardLayer.clear();
        this.billboardLayer.setVisible(false);
        break;
      case "entities":
        this.entityLayer.clear();
        this.entityLayer.setVisible(false);
        break;
    }

    // Activate new tier
    this.currentTier = tier;
    switch (tier) {
      case "points":
        this.pointLayer.setVisible(true);
        break;
      case "billboards":
        this.billboardLayer.setVisible(true);
        break;
      case "entities":
        this.entityLayer.setVisible(true);
        break;
    }
  }
}
