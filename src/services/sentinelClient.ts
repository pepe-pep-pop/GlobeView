/** Sentinel tile metadata returned by the search endpoint. */
export interface SentinelTile {
  id: string;
  datetime: string | null;
  cloudCover: number | null;
  thumbnailUrl: string | null;
  bbox: number[] | null;
}

interface SearchResponse {
  tiles: SentinelTile[];
}

interface WmtsResponse {
  productId: string;
  wmsUrl: string;
  layers: string;
  note?: string;
}

/**
 * Search the Copernicus STAC catalog for Sentinel imagery.
 *
 * @param bbox - [west, south, east, north] in degrees
 * @param type - "optical" (Sentinel-2 L2A) or "sar" (Sentinel-1 GRD)
 * @param days - look-back window in days (default 30)
 */
export async function searchSentinel(
  bbox: [number, number, number, number],
  type: "optical" | "sar" = "optical",
  days = 30,
): Promise<SentinelTile[]> {
  const params = new URLSearchParams({
    bbox: bbox.join(","),
    type,
    days: String(days),
  });

  const res = await fetch(`/api/sentinel/search?${params}`);
  if (!res.ok) {
    throw new Error(`Sentinel search failed: ${res.status}`);
  }

  const data = (await res.json()) as SearchResponse;
  return data.tiles;
}

/**
 * Get the WMS URL for a specific Sentinel product so CesiumJS can
 * load it as an imagery layer.
 */
export async function getSentinelWmtsUrl(
  productId: string,
): Promise<WmtsResponse> {
  const params = new URLSearchParams({ productId });
  const res = await fetch(`/api/sentinel/wmts-url?${params}`);
  if (!res.ok) {
    throw new Error(`Sentinel WMTS URL request failed: ${res.status}`);
  }
  return (await res.json()) as WmtsResponse;
}
