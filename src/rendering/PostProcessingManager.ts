import { PostProcessStage, Viewer as CesiumViewer } from "cesium";

import nvgShader from "./shaders/nvg.glsl?raw";
import thermalShader from "./shaders/thermal.glsl?raw";
import scanlinesShader from "./shaders/scanlines.glsl?raw";

export type FilterId = "nvg" | "thermal" | "scanlines";

export class PostProcessingManager {
  private viewer: CesiumViewer;
  private nvgStage: PostProcessStage;
  private thermalStage: PostProcessStage;
  private scanlinesStage: PostProcessStage;
  private time = 0;

  constructor(viewer: CesiumViewer) {
    this.viewer = viewer;

    this.nvgStage = new PostProcessStage({
      fragmentShader: nvgShader as string,
      uniforms: {
        intensity: 1.0,
      },
      name: "nvg",
    });
    this.nvgStage.enabled = false;

    this.thermalStage = new PostProcessStage({
      fragmentShader: thermalShader as string,
      uniforms: {
        intensity: 1.0,
      },
      name: "thermal",
    });
    this.thermalStage.enabled = false;

    this.scanlinesStage = new PostProcessStage({
      fragmentShader: scanlinesShader as string,
      uniforms: {
        intensity: 1.0,
        time: () => this.time,
      },
      name: "scanlines",
    });
    this.scanlinesStage.enabled = false;

    viewer.scene.postProcessStages.add(this.nvgStage);
    viewer.scene.postProcessStages.add(this.thermalStage);
    viewer.scene.postProcessStages.add(this.scanlinesStage);

    // Animate time uniform for scanline flicker
    viewer.clock.onTick.addEventListener(() => {
      if (this.scanlinesStage.enabled) {
        this.time += 0.016; // ~60fps tick
        viewer.scene.requestRender();
      }
    });
  }

  setNVG(enabled: boolean): void {
    if (this.nvgStage.enabled === enabled) return;
    this.nvgStage.enabled = enabled;
    // NVG and thermal are mutually exclusive
    if (enabled) this.thermalStage.enabled = false;
    this.viewer.scene.requestRender();
  }

  setThermal(enabled: boolean): void {
    if (this.thermalStage.enabled === enabled) return;
    this.thermalStage.enabled = enabled;
    if (enabled) this.nvgStage.enabled = false;
    this.viewer.scene.requestRender();
  }

  setScanlines(enabled: boolean): void {
    if (this.scanlinesStage.enabled === enabled) return;
    this.scanlinesStage.enabled = enabled;
    this.viewer.scene.requestRender();
  }

  destroy(): void {
    this.viewer.scene.postProcessStages.remove(this.nvgStage);
    this.viewer.scene.postProcessStages.remove(this.thermalStage);
    this.viewer.scene.postProcessStages.remove(this.scanlinesStage);
  }
}
