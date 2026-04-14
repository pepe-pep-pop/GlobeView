import type { EntityPosition, LayerId } from "../types/entities";

/**
 * Pluggable prediction engine interface.
 * Implement this to add new prediction capabilities to GlobeView.
 */
export interface PredictionEngine {
  /** Unique engine identifier */
  readonly id: string;
  /** Human-readable name */
  readonly name: string;
  /** What this engine predicts */
  readonly description: string;
  /** Semantic version */
  readonly version: string;
  /** Which layer types this engine can predict for */
  readonly targetLayers: LayerId[];

  /**
   * Given current observed positions, generate predictions.
   * Called periodically by the prediction loop.
   */
  predict(observed: EntityPosition[]): PredictionResult[];

  /** Optional: initialize the engine (load models, warm up) */
  init?(): Promise<void>;
  /** Optional: teardown */
  destroy?(): void;
}

export interface PredictionResult {
  /** The predicted entity position */
  position: EntityPosition; // classification should be "predicted"
  /** Confidence 0..1 */
  confidence: number;
  /** Which engine generated this */
  engineId: string;
  /** Prediction horizon in ms (how far ahead) */
  horizonMs: number;
  /** Optional uncertainty radius in meters */
  uncertaintyRadius?: number;
}
