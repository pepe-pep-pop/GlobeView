import { entityStore } from "../stores/entityStore";
import type { EntityPosition } from "../types/entities";

type RenderCallback = (positions: Map<string, EntityPosition>) => void;

let animFrameId: number | null = null;
let dirty = false;
let unsubscribe: (() => void) | null = null;

/** Start the render loop. Calls `onUpdate` at ~30fps when entities change. */
export function startRenderLoop(onUpdate: RenderCallback): void {
  if (animFrameId != null) return;

  // Subscribe to store changes
  unsubscribe = entityStore.subscribe(() => {
    dirty = true;
  });

  let lastRender = 0;
  const MIN_INTERVAL = 1000 / 30; // 30fps cap

  function tick(now: number) {
    animFrameId = requestAnimationFrame(tick);

    if (!dirty) return;
    if (now - lastRender < MIN_INTERVAL) return;

    dirty = false;
    lastRender = now;
    onUpdate(entityStore.getState().positions);
  }

  animFrameId = requestAnimationFrame(tick);
}

/** Mark the render loop as dirty (e.g. camera moved, viewport changed). */
export function invalidateRenderLoop(): void {
  dirty = true;
}

/** Stop the render loop. */
export function stopRenderLoop(): void {
  if (animFrameId != null) {
    cancelAnimationFrame(animFrameId);
    animFrameId = null;
  }
  unsubscribe?.();
  unsubscribe = null;
}
