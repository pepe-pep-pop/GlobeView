import {
  Cartesian3,
  Color,
  ConstantPositionProperty,
  ConstantProperty,
  Math as CesiumMath,
  type Rectangle,
  type Viewer,
  type Entity,
} from "cesium";
import type { EntityPosition } from "../types/entities";
import { colorForEntity } from "./predictionStyles";

/** Check if a lat/lon falls within a Rectangle (radians). */
function inView(lat: number, lon: number, rect: Rectangle): boolean {
  const latRad = CesiumMath.toRadians(lat);
  const lonRad = CesiumMath.toRadians(lon);
  return (
    latRad >= rect.south &&
    latRad <= rect.north &&
    lonRad >= rect.west &&
    lonRad <= rect.east
  );
}

/**
 * Renders entities using the CesiumJS Entity API for interactive picking.
 * Used at low altitude (<50 km). Only creates entities visible in viewport.
 */
export class EntityLayer {
  private viewer: Viewer;
  private entityMap = new Map<string, Entity>();
  visible = true;

  constructor(viewer: Viewer) {
    this.viewer = viewer;
  }

  update(positions: Map<string, EntityPosition>): void {
    if (!this.visible) return;

    // Only render entities within the current viewport
    const viewRect = this.viewer.camera.computeViewRectangle();

    const seen = new Set<string>();

    for (const [id, pos] of positions) {
      // Frustum cull: skip entities outside the view
      if (viewRect && !inView(pos.lat, pos.lon, viewRect)) continue;

      seen.add(id);
      const cartesian = Cartesian3.fromDegrees(pos.lon, pos.lat, pos.alt);
      const color = colorForEntity(pos.layerId, pos.classification);

      const existing = this.entityMap.get(id);
      if (existing) {
        (existing.position as ConstantPositionProperty).setValue(cartesian);
        (existing.point!.color as ConstantProperty).setValue(color);
      } else {
        const entity = this.viewer.entities.add({
          id,
          position: cartesian,
          point: {
            pixelSize: 6,
            color,
            outlineColor: Color.BLACK,
            outlineWidth: 1,
          },
          label: pos.label
            ? {
                text: pos.label,
                font: "11px monospace",
                fillColor: Color.WHITE,
                outlineColor: Color.BLACK,
                outlineWidth: 2,
                pixelOffset: { x: 10, y: -10 } as unknown as Cartesian3,
                showBackground: true,
                backgroundColor: Color.BLACK.withAlpha(0.5),
              }
            : undefined,
        });
        this.entityMap.set(id, entity);
      }
    }

    // Remove entities no longer in view or no longer in data
    for (const [id, entity] of this.entityMap) {
      if (!seen.has(id)) {
        this.viewer.entities.remove(entity);
        this.entityMap.delete(id);
      }
    }
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    for (const entity of this.entityMap.values()) {
      entity.show = visible;
    }
  }

  clear(): void {
    for (const entity of this.entityMap.values()) {
      this.viewer.entities.remove(entity);
    }
    this.entityMap.clear();
  }

  destroy(): void {
    this.clear();
  }
}
