import type { LayerId } from "../types/entities";
import type { PredictionEngine } from "./engine";

/**
 * Registry that manages prediction engines.
 * Engines register here and are discovered by the prediction loop.
 */
export class PredictionRegistry {
  private engines = new Map<string, PredictionEngine>();

  register(engine: PredictionEngine): void {
    if (this.engines.has(engine.id)) {
      console.warn(`[predictions] engine "${engine.id}" already registered, replacing`);
    }
    this.engines.set(engine.id, engine);
    console.log(
      `[predictions] registered engine "${engine.name}" v${engine.version} (${engine.id})`,
    );
  }

  unregister(id: string): void {
    const engine = this.engines.get(id);
    if (engine) {
      engine.destroy?.();
      this.engines.delete(id);
      console.log(`[predictions] unregistered engine "${id}"`);
    }
  }

  get(id: string): PredictionEngine | undefined {
    return this.engines.get(id);
  }

  getAll(): PredictionEngine[] {
    return [...this.engines.values()];
  }

  getForLayer(layerId: LayerId): PredictionEngine[] {
    return this.getAll().filter((e) => e.targetLayers.includes(layerId));
  }
}

/** Singleton prediction registry */
export const predictionRegistry = new PredictionRegistry();
