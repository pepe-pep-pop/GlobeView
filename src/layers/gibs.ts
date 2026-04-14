import { UrlTemplateImageryProvider } from "cesium";

// Blue Marble Next Generation via GIBS EPSG:3857 (Web Mercator).
// Uses the same tiling scheme as OpenStreetMap — no custom tiling,
// no level offsets, no 512px tiles. Just works.
//
// Trade-off: Web Mercator doesn't cover poles (±85° lat cutoff).
// Acceptable for Phase 0; can revisit EPSG:4326 later if needed.

export function createGibsImageryProvider(): UrlTemplateImageryProvider {
  return new UrlTemplateImageryProvider({
    url: "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_NextGeneration/default/2004-08-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpg",
    maximumLevel: 8,
    credit: "NASA GIBS / Blue Marble Next Generation",
  });
}
