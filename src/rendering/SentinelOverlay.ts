import {
  Rectangle,
  type Viewer,
  type ImageryLayer,
  WebMapServiceImageryProvider,
} from "cesium";

/**
 * Manages a single Sentinel imagery overlay on the CesiumJS globe.
 * Only one overlay is shown at a time — calling `show()` replaces
 * any previous overlay.
 */
export class SentinelOverlay {
  private viewer: Viewer;
  private activeLayer: ImageryLayer | null = null;

  constructor(viewer: Viewer) {
    this.viewer = viewer;
  }

  /**
   * Add a Sentinel WMS imagery layer to the viewer.
   *
   * @param wmsUrl  - Full WMS endpoint URL (including instance ID)
   * @param layers  - WMS layer name (e.g. "TRUE_COLOR")
   * @param bbox    - [west, south, east, north] in degrees — limits the imagery extent
   */
  show(wmsUrl: string, layers: string, bbox?: [number, number, number, number]): void {
    // Remove any existing overlay first
    this.hide();

    const rectangle = bbox
      ? Rectangle.fromDegrees(bbox[0], bbox[1], bbox[2], bbox[3])
      : undefined;

    const provider = new WebMapServiceImageryProvider({
      url: wmsUrl,
      layers,
      parameters: {
        transparent: "true",
        format: "image/png",
      },
      rectangle,
    });

    this.activeLayer = this.viewer.imageryLayers.addImageryProvider(provider);
    this.activeLayer.alpha = 0.85;
    this.viewer.scene.requestRender();
  }

  /** Remove the current Sentinel overlay, if any. */
  hide(): void {
    if (this.activeLayer) {
      this.viewer.imageryLayers.remove(this.activeLayer, true);
      this.activeLayer = null;
      this.viewer.scene.requestRender();
    }
  }

  /** Whether a Sentinel overlay is currently displayed. */
  get isActive(): boolean {
    return this.activeLayer !== null;
  }

  destroy(): void {
    this.hide();
  }
}
