import type { LayerId } from "../types/entities";

export interface CellStats {
  h3: string;
  centerLat: number;
  centerLon: number;
  /** Human-readable coarse region name, e.g. "North America", "Indian Ocean". */
  region: string;
  count: number;
  layerCounts: Record<string, number>;
  avgSpeed?: number;
  altRange?: [number, number];
}

export type LayerSummary = Partial<Record<LayerId, { count: number; avgSpeed?: number }>>;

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
