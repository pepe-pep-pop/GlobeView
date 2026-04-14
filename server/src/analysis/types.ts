/**
 * Server-side mirror of the analysis types. Kept narrow: the server doesn't
 * need to know about LayerId unions — it treats layer IDs as strings.
 */

export interface CellStats {
  h3: string;
  centerLat: number;
  centerLon: number;
  region: string;
  count: number;
  layerCounts: Record<string, number>;
  avgSpeed?: number;
  altRange?: [number, number];
}

export type LayerSummary = Record<string, { count: number; avgSpeed?: number }>;

export interface ReducedContext {
  timestamp: number;
  totalEntities: number;
  layerSummary: LayerSummary;
  flaggedCells: CellStats[];
}

export interface BriefingResult {
  id: string;
  engineId: string;
  timestamp: number;
  severity: "info" | "warning" | "critical";
  title: string;
  body: string;
  affectedLayerIds: string[];
  affectedRegion?: {
    minLat: number;
    maxLat: number;
    minLon: number;
    maxLon: number;
  };
}
