import {
  Viewer,
  Entity,
  Cartesian3,
  Color,
  CallbackProperty,
  ConstantProperty,
  JulianDate,
  EllipseGraphics,
} from "cesium";
import type { EntityPosition } from "../types/entities";

/** Duration (ms) before an alert ring auto-removes. */
const ALERT_RING_TTL_MS = 10 * 60 * 1000; // 10 minutes

/** Maximum number of rings (anomaly + alert combined). */
const MAX_RINGS = 50;

/** Radius of each ring in meters. */
const RING_RADIUS = 50_000; // 50 km

const ANOMALY_RING_COLOR = Color.fromCssColorString("#ff2a9b");
const ALERT_CRITICAL_COLOR = Color.fromCssColorString("#ff4444");
const ALERT_WARNING_COLOR = Color.fromCssColorString("#ffb347");

interface RingEntry {
  entity: Entity;
  /** "anomaly" rings track an entity id; "alert" rings track an alert id. */
  kind: "anomaly" | "alert";
  /** The anomaly entity id or alert id. */
  sourceId: string;
  createdAt: number; // epoch ms
}

/**
 * Manages pulsing ellipse rings on the globe for anomalous entities and
 * critical/warning alerts.
 */
export class PulseRingManager {
  private viewer: Viewer;
  private rings: RingEntry[] = [];
  private tickListener: ((clock: { currentTime: JulianDate }) => void) | null = null;
  /** Cached pulse value so CallbackProperty closures can read it cheaply. */
  private currentOutlineWidth = 2;

  constructor(viewer: Viewer) {
    this.viewer = viewer;

    // Register onTick for animation
    this.tickListener = (clock) => {
      this.tick(clock.currentTime);
    };
    this.viewer.clock.onTick.addEventListener(this.tickListener);
  }

  // ---- Public API ----

  /** Called on each Cesium clock tick to animate rings and prune expired ones. */
  tick(currentTime: JulianDate): void {
    if (this.rings.length === 0) return;

    // Compute sine-wave outline width (2-second period, range 2..4)
    const totalSeconds = JulianDate.toDate(currentTime).getTime() / 1000;
    const t = totalSeconds % 2; // 0..2
    this.currentOutlineWidth = 2 + 2 * Math.sin(t * Math.PI);

    // Prune expired alert rings
    const now = Date.now();
    let pruned = false;
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const ring = this.rings[i];
      if (ring.kind === "alert" && now - ring.createdAt > ALERT_RING_TTL_MS) {
        this.removeRingAt(i);
        pruned = true;
      }
    }

    // requestRender so the animation is visible under requestRenderMode
    if (this.rings.length > 0 || pruned) {
      this.viewer.scene.requestRender();
    }
  }

  /**
   * Sync with entity store: add rings for newly anomalous entities,
   * remove rings for entities that are no longer anomalous.
   * Merges positions within 0.1 deg to avoid overlapping rings.
   */
  syncEntities(positions: Map<string, EntityPosition>): void {
    // Collect currently anomalous entity IDs and their positions
    const anomalyPositions = new Map<string, { lat: number; lon: number }>();
    for (const [id, pos] of positions) {
      if (pos.classification === "anomaly") {
        anomalyPositions.set(id, { lat: pos.lat, lon: pos.lon });
      }
    }

    // Remove anomaly rings for entities no longer flagged
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const ring = this.rings[i];
      if (ring.kind === "anomaly" && !anomalyPositions.has(ring.sourceId)) {
        this.removeRingAt(i);
      }
    }

    // Determine which anomaly entities already have a ring
    const existingAnomalyIds = new Set<string>();
    for (const ring of this.rings) {
      if (ring.kind === "anomaly") {
        existingAnomalyIds.add(ring.sourceId);
      }
    }

    // Collect positions of existing anomaly rings for proximity merging
    const existingPositions: { lat: number; lon: number }[] = [];
    for (const ring of this.rings) {
      if (ring.kind === "anomaly") {
        const pos = anomalyPositions.get(ring.sourceId);
        if (pos) existingPositions.push(pos);
      }
    }

    // Add new anomaly rings, skipping entities near an existing ring
    for (const [id, pos] of anomalyPositions) {
      if (existingAnomalyIds.has(id)) continue;

      // Merge check: skip if within 0.1 deg of any existing ring position
      const tooClose = existingPositions.some(
        (ep) => Math.abs(ep.lat - pos.lat) < 0.1 && Math.abs(ep.lon - pos.lon) < 0.1,
      );
      if (tooClose) continue;

      this.addRing("anomaly", id, pos.lat, pos.lon, ANOMALY_RING_COLOR);
      existingPositions.push(pos);
    }
  }

  /** Add a ring for a critical/warning alert's affected region. */
  addAlertRing(
    alertId: string,
    region: { minLat: number; maxLat: number; minLon: number; maxLon: number },
    severity: "critical" | "warning" = "critical",
  ): void {
    // Don't duplicate
    if (this.rings.some((r) => r.kind === "alert" && r.sourceId === alertId)) return;

    const centerLat = (region.minLat + region.maxLat) / 2;
    const centerLon = (region.minLon + region.maxLon) / 2;
    const color = severity === "critical" ? ALERT_CRITICAL_COLOR : ALERT_WARNING_COLOR;

    this.addRing("alert", alertId, centerLat, centerLon, color);
  }

  /** Remove an alert ring by id. */
  removeAlertRing(alertId: string): void {
    const idx = this.rings.findIndex(
      (r) => r.kind === "alert" && r.sourceId === alertId,
    );
    if (idx !== -1) this.removeRingAt(idx);
  }

  destroy(): void {
    if (this.tickListener) {
      this.viewer.clock.onTick.removeEventListener(this.tickListener);
      this.tickListener = null;
    }
    // Remove all ring entities from the viewer
    for (const ring of this.rings) {
      if (this.viewer.entities.contains(ring.entity)) {
        this.viewer.entities.remove(ring.entity);
      }
    }
    this.rings = [];
  }

  // ---- Internal helpers ----

  private addRing(
    kind: "anomaly" | "alert",
    sourceId: string,
    lat: number,
    lon: number,
    color: Color,
  ): void {
    // Enforce ring limit — evict oldest first
    while (this.rings.length >= MAX_RINGS) {
      this.removeRingAt(0);
    }

    const outlineWidthCb = new CallbackProperty(() => this.currentOutlineWidth, false);

    const entity = this.viewer.entities.add({
      position: Cartesian3.fromDegrees(lon, lat),
      ellipse: new EllipseGraphics({
        semiMajorAxis: new ConstantProperty(RING_RADIUS),
        semiMinorAxis: new ConstantProperty(RING_RADIUS),
        fill: new ConstantProperty(false),
        outline: new ConstantProperty(true),
        outlineColor: new ConstantProperty(color),
        outlineWidth: outlineWidthCb as unknown as undefined, // Cesium types are imprecise for CallbackProperty
      }),
    });

    this.rings.push({
      entity,
      kind,
      sourceId,
      createdAt: Date.now(),
    });
  }

  private removeRingAt(index: number): void {
    const ring = this.rings[index];
    if (this.viewer.entities.contains(ring.entity)) {
      this.viewer.entities.remove(ring.entity);
    }
    this.rings.splice(index, 1);
  }
}
