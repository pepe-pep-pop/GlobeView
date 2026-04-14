/**
 * Coarse continent/ocean classifier (server-side duplicate of
 * `src/analysis/dataReducer.ts` → `classifyRegion`). Kept in sync manually —
 * the frontend copy can't be imported server-side because it transitively
 * pulls in Vite-specific types via `../types/entities`.
 */
export function classifyRegion(lat: number, lon: number): string {
  if (lat < -60) return "Antarctica";
  if (lat > 66) {
    if (lon > -10 && lon < 180) return "Arctic (Eurasian)";
    return "Arctic (North American)";
  }

  if (lat >= 36 && lat <= 71 && lon >= -10 && lon <= 40) return "Europe";
  if (lat >= -35 && lat <= 37 && lon >= -18 && lon <= 52) return "Africa";
  if (lat >= 12 && lat <= 42 && lon >= 34 && lon <= 63) return "Middle East";
  if (lat >= 5 && lat <= 38 && lon >= 60 && lon <= 97) return "South Asia";
  if (lat >= 18 && lat <= 55 && lon >= 97 && lon <= 150) return "East Asia";
  if (lat >= -11 && lat <= 23 && lon >= 92 && lon <= 141) return "Southeast Asia";
  if (lat >= 40 && lat <= 78 && lon >= 40 && lon <= 180) return "Russia / Central Asia";
  if (lat >= -47 && lat <= -10 && lon >= 110 && lon <= 180) return "Australia / Oceania";
  if (lat >= -30 && lat <= 0 && lon >= 140 && lon <= 180) return "Melanesia";
  if (lat >= 7 && lat <= 72 && lon >= -170 && lon <= -50) return "North America";
  if (lat >= -56 && lat <= 13 && lon >= -82 && lon <= -34) return "South America";

  if (lat > 0) {
    if (lon >= -80 && lon <= 20) return "North Atlantic Ocean";
    if (lon >= 20 && lon <= 120) return "North Indian Ocean";
    if ((lon >= 120 && lon <= 180) || (lon >= -180 && lon <= -80))
      return "North Pacific Ocean";
  } else {
    if (lon >= -70 && lon <= 20) return "South Atlantic Ocean";
    if (lon >= 20 && lon <= 120) return "South Indian Ocean";
    if ((lon >= 120 && lon <= 180) || (lon >= -180 && lon <= -70))
      return "South Pacific Ocean";
  }

  return "Open Ocean";
}
