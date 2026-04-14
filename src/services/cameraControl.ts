/**
 * Shared camera control bridge. Globe.tsx registers the flyTo implementation
 * once the Cesium viewer is up; any component (SearchBar, AlertsPanel, future
 * features) can trigger camera moves without holding a direct reference to
 * the viewer.
 */

export interface GeoRectangle {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
}

type FlyToFn = (rect: GeoRectangle) => void;

let _flyTo: FlyToFn | null = null;

export function setGlobeFlyTo(fn: FlyToFn | null): void {
  _flyTo = fn;
}

export function flyToRectangle(rect: GeoRectangle): void {
  if (_flyTo) _flyTo(rect);
  else console.warn("[cameraControl] flyToRectangle called before viewer ready");
}
