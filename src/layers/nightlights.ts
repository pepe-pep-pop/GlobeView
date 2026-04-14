import { UrlTemplateImageryProvider } from "cesium";

/**
 * VIIRS Day/Night Band imagery from NASA GIBS (EPSG:3857).
 * Shows nighttime lights — useful as a toggleable overlay.
 */
export function createNightLightsProvider(): UrlTemplateImageryProvider {
  // Use a recent date; this layer has daily snapshots
  const yesterday = new Date(Date.now() - 86400000)
    .toISOString()
    .slice(0, 10);

  return new UrlTemplateImageryProvider({
    url: `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_SNPP_DayNightBand_AtSensor_M15/default/${yesterday}/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png`,
    maximumLevel: 8,
    credit: "NASA GIBS / VIIRS Day Night Band",
  });
}
