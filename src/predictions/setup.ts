import { aftershockEngine } from "./engines/aftershockEngine";
import { darkVesselEngine } from "./engines/darkVesselEngine";
import { trajectoryEngine } from "./engines/trajectoryEngine";
import { startPredictionLoop, stopPredictionLoop } from "./predictionLoop";
import { predictionRegistry } from "./registry";

/**
 * Initialize the prediction framework:
 * register all engines and start the prediction loop.
 */
export async function initPredictions(): Promise<void> {
  // Register engines
  predictionRegistry.register(trajectoryEngine);
  predictionRegistry.register(darkVesselEngine);
  predictionRegistry.register(aftershockEngine);

  // Initialize engines that need async setup
  if (trajectoryEngine.init) {
    await trajectoryEngine.init();
  }
  if (darkVesselEngine.init) {
    await darkVesselEngine.init();
  }
  if (aftershockEngine.init) {
    await aftershockEngine.init();
  }

  // Start the loop
  startPredictionLoop();
}

/**
 * Tear down the prediction framework:
 * stop the loop and unregister all engines.
 */
export function destroyPredictions(): void {
  stopPredictionLoop();
  for (const engine of predictionRegistry.getAll()) {
    predictionRegistry.unregister(engine.id);
  }
}
