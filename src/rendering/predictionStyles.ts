import { Color } from "cesium";

export const OBSERVED_COLOR = Color.CYAN;
export const PREDICTED_COLOR = Color.ORANGE.withAlpha(0.7);
// Anomaly color must stand out against all layer colors. Yellow collides
// with events (also YELLOW) and earthquakes (#FFD700). Hot pink #ff2a9b is
// unused elsewhere and reads well on both dark imagery and night lights.
export const ANOMALY_COLOR = Color.fromCssColorString("#ff2a9b");

export const OBSERVED_POINT_SIZE = 4;
export const PREDICTED_POINT_SIZE = 4;
export const ANOMALY_POINT_SIZE = 11;

export const SATELLITE_COLOR = Color.WHITE;
export const SATELLITE_POINT_SIZE = 3;

const LAYER_COLORS: Record<string, Color> = {
  aircraft: OBSERVED_COLOR,
  satellites: SATELLITE_COLOR,
  earthquakes: Color.fromCssColorString("#FFD700"), // gold
  fires: Color.RED,
  maritime: Color.DODGERBLUE,
  events: Color.YELLOW,
  jamming: Color.MAGENTA,
  outages: Color.fromCssColorString("#ff6600"),
  airspace: Color.fromCssColorString("#ff00ff"), // magenta-pink
  financial: Color.fromCssColorString("#00ff88"), // green
  vbd: Color.fromCssColorString("#00ccff"), // light cyan
};

export function colorForEntity(
  layerId: string,
  classification: string,
): Color {
  if (classification === "anomaly") return ANOMALY_COLOR;
  if (classification === "predicted") return PREDICTED_COLOR;
  return LAYER_COLORS[layerId] ?? OBSERVED_COLOR;
}

export function pointSizeForEntity(
  layerId: string,
  classification: string,
): number {
  if (classification === "anomaly") return ANOMALY_POINT_SIZE;
  if (classification === "predicted") return PREDICTED_POINT_SIZE;
  if (layerId === "satellites") return SATELLITE_POINT_SIZE;
  if (layerId === "earthquakes") return 6;
  if (layerId === "jamming") return 8;
  if (layerId === "outages") return 8;
  if (layerId === "airspace") return 8;
  if (layerId === "financial") return 6;
  if (layerId === "vbd") return 5;
  return OBSERVED_POINT_SIZE;
}
