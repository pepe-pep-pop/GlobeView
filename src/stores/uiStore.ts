import { create } from "zustand";
import type { LayerId } from "../types/entities";
import type { FilterId } from "../rendering/PostProcessingManager";

export interface EntityFilters {
  /** Minimum altitude in meters (inclusive). null = no lower bound. */
  altitudeMin: number | null;
  /** Maximum altitude in meters (inclusive). null = no upper bound. */
  altitudeMax: number | null;
  /** Minimum speed in m/s (inclusive). null = no lower bound. */
  speedMin: number | null;
  /** Maximum speed in m/s (inclusive). null = no upper bound. */
  speedMax: number | null;
}

const DEFAULT_ENTITY_FILTERS: EntityFilters = {
  altitudeMin: null,
  altitudeMax: null,
  speedMin: null,
  speedMax: null,
};

export interface UiState {
  layers: Record<LayerId, boolean>;
  toggleLayer: (id: LayerId) => void;
  filters: Record<FilterId, boolean>;
  toggleFilter: (id: FilterId) => void;
  selectedEntityId: string | null;
  selectEntity: (id: string | null) => void;
  /** Whether prediction engines are active */
  predictions: boolean;
  togglePredictions: () => void;
  /** Whether the statistical anomaly engine is active */
  anomalyEngineEnabled: boolean;
  toggleAnomalyEngine: () => void;
  /** null = live/present, "YYYY-MM-DD" = historical mode */
  historicalDate: string | null;
  setHistoricalDate: (date: string | null) => void;
  /** Search/filter query string */
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  /** Range-based entity filters (altitude/speed). */
  entityFilters: EntityFilters;
  setEntityFilter: (key: keyof EntityFilters, value: number | null) => void;
  resetEntityFilters: () => void;
}

export const useUiStore = create<UiState>((set) => ({
  layers: {
    aircraft: true,
    satellites: true,
    nightlights: false,
    earthquakes: true,
    fires: true,
    maritime: true,
    events: true,
    jamming: true,
    outages: true,
    airspace: true,
    financial: false,
    vbd: true,
  },

  toggleLayer: (id) =>
    set((state) => ({
      layers: { ...state.layers, [id]: !state.layers[id] },
    })),

  filters: {
    nvg: false,
    thermal: false,
    scanlines: false,
  },

  toggleFilter: (id) =>
    set((state) => {
      const next = { ...state.filters, [id]: !state.filters[id] };
      // NVG and thermal are mutually exclusive
      if (id === "nvg" && next.nvg) next.thermal = false;
      if (id === "thermal" && next.thermal) next.nvg = false;
      return { filters: next };
    }),

  selectedEntityId: null,

  selectEntity: (id) => set({ selectedEntityId: id }),

  predictions: true,

  togglePredictions: () =>
    set((state) => ({ predictions: !state.predictions })),

  anomalyEngineEnabled: true,

  toggleAnomalyEngine: () =>
    set((state) => ({ anomalyEngineEnabled: !state.anomalyEngineEnabled })),

  historicalDate: null,

  setHistoricalDate: (date) => set({ historicalDate: date }),

  searchQuery: "",

  setSearchQuery: (q) => set({ searchQuery: q }),

  entityFilters: { ...DEFAULT_ENTITY_FILTERS },

  setEntityFilter: (key, value) =>
    set((state) => ({
      entityFilters: { ...state.entityFilters, [key]: value },
    })),

  resetEntityFilters: () =>
    set({ entityFilters: { ...DEFAULT_ENTITY_FILTERS } }),
}));
