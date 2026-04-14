import { createStore } from "zustand/vanilla";
import type { EntityClassification, EntityPosition, LayerId } from "../types/entities";

export interface EntityState {
  positions: Map<string, EntityPosition>;
  /** Upsert a batch of entities into the store. */
  updateBatch: (entities: EntityPosition[]) => void;
  /** Remove all entities belonging to a layer. */
  removeByLayer: (layerId: LayerId) => void;
  /** Remove specific entity IDs. */
  removeByIds: (ids: string[]) => void;
  /** Clear all entity positions. */
  clear: () => void;
  /** Partial update: reclassify a set of entity IDs without touching other fields.
   *  Bumps each entity's `timestamp` so downstream renderers notice the change. */
  setClassification: (ids: string[], classification: EntityClassification) => void;
}

export const entityStore = createStore<EntityState>((set) => ({
  positions: new Map(),

  updateBatch: (entities) =>
    set((state) => {
      // Mutate-then-replace: avoids copying the entire Map on every batch.
      // We create a new Map identity only when needed so Zustand detects the change,
      // but we reuse the internal entries by constructing from the existing map.
      const next = new Map(state.positions);
      for (const e of entities) {
        next.set(e.id, e);
      }
      return { positions: next };
    }),

  removeByLayer: (layerId) =>
    set((state) => {
      // Only create a new map if there are entries to remove
      let hasAny = false;
      for (const e of state.positions.values()) {
        if (e.layerId === layerId) { hasAny = true; break; }
      }
      if (!hasAny) return state;

      const next = new Map<string, EntityPosition>();
      for (const [id, e] of state.positions) {
        if (e.layerId !== layerId) next.set(id, e);
      }
      return { positions: next };
    }),

  removeByIds: (ids) =>
    set((state) => {
      if (ids.length === 0) return state;
      const next = new Map(state.positions);
      for (const id of ids) {
        next.delete(id);
      }
      return { positions: next };
    }),

  clear: () => set({ positions: new Map() }),

  setClassification: (ids, classification) =>
    set((state) => {
      if (ids.length === 0) return state;
      let changed = false;
      const next = new Map(state.positions);
      const bumpedTs = Date.now();
      for (const id of ids) {
        const existing = next.get(id);
        if (!existing) continue;
        if (existing.classification === classification) continue;
        next.set(id, {
          ...existing,
          classification,
          // Bump timestamp so rendering layers (which skip updates on unchanged
          // timestamps) pick up the color/size change on the next frame.
          timestamp: bumpedTs,
        });
        changed = true;
      }
      if (!changed) return state;
      return { positions: next };
    }),
}));
