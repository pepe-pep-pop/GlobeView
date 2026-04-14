import { useEffect, useRef } from "react";
import {
  Viewer as CesiumViewer,
  Ion,
  ClockRange,
  JulianDate,
  Cartesian3,
  Math as CesiumMath,
  Rectangle,
  defined,
  type ImageryLayer,
  ScreenSpaceEventHandler,
  ScreenSpaceEventType,
} from "cesium";
import "cesium/Build/Cesium/Widgets/widgets.css";
import { createGibsImageryProvider } from "../layers/gibs";
import { createMapTilerTerrainProvider } from "../layers/terrain";
import { createNightLightsProvider } from "../layers/nightlights";
import { LODPipeline } from "../rendering/LODPipeline";
import { PostProcessingManager } from "../rendering/PostProcessingManager";
import { startSSE, stopSSE, propagateSatellites } from "../services/sseClient";
import { startRenderLoop, stopRenderLoop, invalidateRenderLoop } from "../services/renderLoop";
import { onClockTick, setTimeTravelViewer } from "../services/timeTravel";
import { useUiStore } from "../stores/uiStore";
import type { LayerId, EntityPosition } from "../types/entities";
import { initPredictions, destroyPredictions } from "../predictions/setup";
import { setFlyToHandler } from "./SearchBar";
import { setExportViewer } from "./ExportMenu";
import { setGlobeFlyTo } from "../services/cameraControl";
import { startAnalysisLoop, stopAnalysisLoop } from "../analysis/analysisLoop";
import {
  initStatAnomalyEngine,
  destroyStatAnomalyEngine,
} from "../analysis/anomalySetup";
import { PulseRingManager } from "../rendering/PulseRingManager";
import { entityStore } from "../stores/entityStore";
import { useAlertStore } from "../stores/alertStore";

// No Cesium Ion dependency
Ion.defaultAccessToken = undefined as unknown as string;

export default function Globe() {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<CesiumViewer | null>(null);
  const pipelineRef = useRef<LODPipeline | null>(null);
  const nightLayerRef = useRef<ImageryLayer | null>(null);

  useEffect(() => {
    if (!containerRef.current || viewerRef.current) return;

    const viewer = new CesiumViewer(containerRef.current, {
      baseLayer: false,
      baseLayerPicker: false,
      geocoder: false,
      homeButton: false,
      sceneModePicker: false,
      navigationHelpButton: false,
      animation: true,
      timeline: true,
      fullscreenButton: false,
      vrButton: false,
      infoBox: false,
      selectionIndicator: false,
    });

    viewerRef.current = viewer;

    // Provide viewer to time-travel service for imagery switching
    setTimeTravelViewer(viewer);

    // Performance: only render when needed
    viewer.scene.requestRenderMode = true;
    viewer.scene.maximumRenderTimeChange = Infinity;

    // Clock: real-time, unbounded
    viewer.clock.shouldAnimate = true;
    viewer.clock.multiplier = 1;
    viewer.clock.clockRange = ClockRange.UNBOUNDED;

    // GIBS Blue Marble as base imagery
    viewer.imageryLayers.addImageryProvider(createGibsImageryProvider());

    // VIIRS Night Lights as toggleable overlay (hidden by default)
    const nightLayer = viewer.imageryLayers.addImageryProvider(
      createNightLightsProvider(),
    );
    nightLayer.show = false;
    nightLayer.alpha = 0.8;
    nightLayerRef.current = nightLayer;

    // Terrain
    createMapTilerTerrainProvider()
      .then((terrain) => {
        if (viewer.isDestroyed()) return;
        viewer.terrainProvider = terrain;
      })
      .catch(() => {
        console.warn("Terrain loading failed — using flat ellipsoid.");
      });

    // LOD pipeline
    const pipeline = new LODPipeline(viewer);
    pipelineRef.current = pipeline;

    // Post-processing shaders
    const postProcessing = new PostProcessingManager(viewer);

    // Render loop: store → LOD pipeline
    startRenderLoop((positions) => {
      pipeline.update(positions);
    });

    // Start SSE connection to aggregation server
    startSSE();

    // Initialize prediction engines and start prediction loop
    initPredictions().catch((err) => {
      console.error("[predictions] init failed:", err);
    });

    // Statistical anomaly engine — piggybacks on the prediction loop cadence
    initStatAnomalyEngine();

    // Propagate satellites on clock tick (1 Hz throttle)
    let lastPropMs = 0;
    const onTick = () => {
      viewer.scene.requestRender();
      const currentTime = viewer.clock.currentTime;
      const clockMs = JulianDate.toDate(currentTime).getTime();
      if (Math.abs(clockMs - lastPropMs) > 1000) {
        lastPropMs = clockMs;
        propagateSatellites(clockMs);
      }
      onClockTick(viewer, currentTime);
    };
    viewer.clock.onTick.addEventListener(onTick);

    // Re-render entity layer when camera moves (viewport culling)
    viewer.camera.changed.addEventListener(invalidateRenderLoop);
    viewer.camera.percentageChanged = 0.1; // fire after 10% view change

    // Entity click handler — pick primitives and select entities
    const clickHandler = new ScreenSpaceEventHandler(viewer.scene.canvas);
    clickHandler.setInputAction(
      (event: { position: { x: number; y: number } }) => {
        const picked = viewer.scene.pick(event.position);
        if (defined(picked) && picked.id != null) {
          // Cesium entities have an id property; primitive picks may have
          // an id attached by the rendering layers.
          const entityId =
            typeof picked.id === "string"
              ? picked.id
              : typeof picked.id?.id === "string"
                ? picked.id.id
                : null;
          if (entityId) {
            useUiStore.getState().selectEntity(entityId);
          }
        } else if (defined(picked) && picked.primitive?._entityId) {
          // Some rendering layers attach _entityId to primitives
          useUiStore.getState().selectEntity(picked.primitive._entityId as string);
        } else {
          // Clicked empty space — deselect
          useUiStore.getState().selectEntity(null);
        }
      },
      ScreenSpaceEventType.LEFT_CLICK,
    );

    // Provide flyTo handler for SearchBar
    const flyTo = (pos: EntityPosition) => {
      if (viewer.isDestroyed()) return;
      const destination = Cartesian3.fromDegrees(
        pos.lon,
        pos.lat,
        Math.max(pos.alt + 50_000, 100_000),
      );
      viewer.camera.flyTo({
        destination,
        orientation: {
          heading: CesiumMath.toRadians(0),
          pitch: CesiumMath.toRadians(-45),
          roll: 0,
        },
        duration: 1.5,
      });
    };
    setFlyToHandler(flyTo);

    // Shared camera control bridge (used by AlertsPanel "Locate" etc.)
    setGlobeFlyTo((rect) => {
      if (viewer.isDestroyed()) return;
      viewer.camera.flyTo({
        destination: Rectangle.fromDegrees(
          rect.minLon,
          rect.minLat,
          rect.maxLon,
          rect.maxLat,
        ),
        duration: 1.5,
      });
    });

    // Start periodic AI analysis briefings (frontend drives schedule)
    startAnalysisLoop();

    // Pulse ring manager — visual highlighting for anomalies and alerts
    const pulseRingManager = new PulseRingManager(viewer);

    // Subscribe to entity store for anomaly rings (throttled to 1 Hz)
    let lastPulseSyncMs = 0;
    const unsubEntityPulse = entityStore.subscribe((state) => {
      const now = Date.now();
      if (now - lastPulseSyncMs < 1000) return;
      lastPulseSyncMs = now;
      pulseRingManager.syncEntities(state.positions);
    });

    // Subscribe to alert store for alert rings
    let knownAlertIds = new Set<string>();
    const unsubAlertPulse = useAlertStore.subscribe((state) => {
      const currentIds = new Set<string>();
      for (const alert of state.alerts) {
        currentIds.add(alert.id);
        if (
          !knownAlertIds.has(alert.id) &&
          alert.affectedRegion &&
          (alert.severity === "critical" || alert.severity === "warning")
        ) {
          pulseRingManager.addAlertRing(alert.id, alert.affectedRegion, alert.severity);
        }
      }
      // Remove rings for alerts that have been dismissed
      for (const oldId of knownAlertIds) {
        if (!currentIds.has(oldId)) {
          pulseRingManager.removeAlertRing(oldId);
        }
      }
      knownAlertIds = currentIds;
    });

    // Expose viewer for ExportMenu
    setExportViewer(viewer);

    // Subscribe to layer toggles + filter toggles
    const unsubLayers = useUiStore.subscribe((state) => {
      const entityLayerIds: LayerId[] = [
        "aircraft", "satellites", "earthquakes", "fires",
        "maritime", "events", "jamming", "outages", "airspace",
        "financial", "vbd",
      ];
      for (const id of entityLayerIds) {
        pipeline.setLayerEnabled(id, state.layers[id]);
      }
      if (nightLayerRef.current) {
        nightLayerRef.current.show = state.layers.nightlights;
      }
      // Post-processing filters
      postProcessing.setNVG(state.filters.nvg);
      postProcessing.setThermal(state.filters.thermal);
      postProcessing.setScanlines(state.filters.scanlines);

      viewer.scene.requestRender();
    });

    return () => {
      unsubEntityPulse();
      unsubAlertPulse();
      pulseRingManager.destroy();
      unsubLayers();
      clickHandler.destroy();
      setFlyToHandler(null);
      setGlobeFlyTo(null);
      setTimeTravelViewer(null);
      stopAnalysisLoop();
      setExportViewer(null);
      viewer.camera.changed.removeEventListener(invalidateRenderLoop);
      viewer.clock.onTick.removeEventListener(onTick);
      stopRenderLoop();
      destroyStatAnomalyEngine();
      destroyPredictions();
      stopSSE();
      postProcessing.destroy();
      pipeline.destroy();
      pipelineRef.current = null;
      if (viewerRef.current && !viewerRef.current.isDestroyed()) {
        viewerRef.current.destroy();
        viewerRef.current = null;
      }
    };
  }, []);

  return <div ref={containerRef} style={{ width: "100%", height: "100%" }} />;
}
