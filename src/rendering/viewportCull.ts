import { Math as CesiumMath, type Camera, type Rectangle } from "cesium";

/**
 * Viewport bounds in degrees with padding applied.
 * Used for fast lat/lon culling without Cesium math per entity.
 */
export interface ViewBounds {
  south: number;
  north: number;
  west: number;
  east: number;
  /** True when the view wraps around the antimeridian (west > east in degrees). */
  wrapsAntimeridian: boolean;
}

/** Padding factor applied to the viewport rectangle (fraction of width/height). */
const PAD = 0.1;

/**
 * Compute padded viewport bounds in degrees from the camera.
 * Returns null when the camera sees the entire globe (no culling needed).
 */
export function computeViewBounds(camera: Camera): ViewBounds | null {
  const rect: Rectangle | undefined = camera.computeViewRectangle();
  if (!rect) return null; // full globe visible

  const latRange = rect.north - rect.south;
  const lonRange = rect.east - rect.west;

  // If the rectangle spans more than half the world, skip culling
  // (viewing the globe from far away — culling does more harm than good)
  if (latRange > Math.PI * 0.8 || lonRange > Math.PI * 0.8) return null;

  const latPad = latRange * PAD;
  const lonPad = lonRange * PAD;

  const south = CesiumMath.toDegrees(rect.south - latPad);
  const north = CesiumMath.toDegrees(rect.north + latPad);
  let west = CesiumMath.toDegrees(rect.west - lonPad);
  let east = CesiumMath.toDegrees(rect.east + lonPad);

  // Clamp latitude
  const clampedSouth = Math.max(south, -90);
  const clampedNorth = Math.min(north, 90);

  // Normalize longitude to [-180, 180]
  if (west < -180) west += 360;
  if (east > 180) east -= 360;

  const wrapsAntimeridian = west > east;

  return {
    south: clampedSouth,
    north: clampedNorth,
    west,
    east,
    wrapsAntimeridian,
  };
}

/** Fast check: is (lat, lon) in degrees inside the view bounds? */
export function isInView(lat: number, lon: number, vb: ViewBounds): boolean {
  if (lat < vb.south || lat > vb.north) return false;
  if (vb.wrapsAntimeridian) {
    // View crosses antimeridian: entity is visible if lon >= west OR lon <= east
    return lon >= vb.west || lon <= vb.east;
  }
  return lon >= vb.west && lon <= vb.east;
}
