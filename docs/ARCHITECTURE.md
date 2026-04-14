# Architecture

GlobeView is a two-process application:

- **Frontend** — Vite + React 19 + CesiumJS + TypeScript (strict mode), root of the repo.
- **Backend** — Fastify + TypeScript in `server/`, aggregates feeds and fans out to clients.

They share one `.env` file at the repo root. The server reads it via
`tsx --env-file=../.env`; the frontend reads `VITE_*` variables through Vite.

## One-way data flow

All live data flows in one direction:

```
External APIs
     │
     ▼
Fastify feeds  (one file per source, each polls on its own cadence)
     │
     ▼
SSE fan-out   (single /sse endpoint, events tagged by layer)
     │
     ▼
Web Workers   (one per layer — parse + transform off the main thread)
     │
     ▼
Zustand vanilla store  (Map<entityId, EntityPosition>, single source of truth)
     │
     ▼
Render loop   (30 fps, rAF)
     │
     ▼
LOD pipeline  (points → billboards → labeled entities, by camera altitude)
     │
     ▼
CesiumJS Viewer
```

**React is used only for UI chrome** — layer panel, search bar, entity detail,
alerts panel. It does **not** render entities. Entities go through a dedicated
LOD pipeline that writes directly into Cesium primitive collections, because
reconciling 10 K live-updating React components at 30 fps is not a thing you do.

## Why two Zustand stores

- `entityStore` is **vanilla** Zustand (`createStore`, not the React hook). It
  holds all live entity positions and is written to on every SSE event and
  every worker result — hundreds to thousands of writes per second. Making
  this React-reactive would trigger a re-render storm.
- `uiStore` is the **React** variant (`create`). It holds UI state (layer
  toggles, filter toggles, selected entity, search query). Low-frequency,
  user-driven changes.

## LOD pipeline — three tiers by camera altitude

- **> 500 km** — `PointPrimitiveCollection`. Cheapest primitive Cesium offers;
  used for the full-globe view where you see thousands of dots at once.
- **50–500 km** — `BillboardCollection` with tinted sprites. Mid-zoom, still
  cheap per-primitive but allows icon variation.
- **< 50 km** — full Cesium `Entity` objects with labels. Used for picking,
  entity detail panel, close-up inspection.

Tier transitions clear the outgoing tier's collection. All three tiers:

- Skip `Cartesian3.fromDegrees()` for entities outside a padded viewport
  bounding box (satellites are exempt — they're globally distributed).
- Skip updates when `pos.timestamp` is unchanged since last frame.
- Prune stale entities (>2 min untouched) every 30 s.

## Feed architecture

Every feed is one file in `server/src/feeds/`. Each feed:

1. Polls its external API on its own interval.
2. Caches its current result in-memory.
3. Exports a `getCachedX()` function.
4. Calls `broadcast(eventType, payload)` to push deltas to SSE clients.

On a new SSE connection (`server/src/routes/sse.ts`), every cached result is
replayed immediately. This is why a late-connecting client still sees populated
layers without waiting a full poll cycle.

## Satellites are a special case

Satellites don't follow the "parse → push positions" pattern. The CelesTrak
feed pushes raw OMM/JSON records; the satellite worker calls `satellite.js`
`json2satrec()` to build SGP4 records once, then **re-propagates all ~150
satellites on every Cesium clock tick** based on the current timeline time.
This is the only layer driven by the clock rather than by SSE events.

## AI pipelines

Two independent AI pipelines run alongside the observation layers:

### Situation Report briefings (every 5 min)

1. A Web Worker bins the entity store into H3 res-4 cells (~400 km).
2. Computes per-cell layer counts + z-score flagging (top 20 anomalous cells).
3. Tags each flagged cell with a coarse region name (continent / ocean).
4. POSTs numeric data + region names only (no user-controlled strings) to
   `/api/analysis/brief`.
5. Server calls an OpenAI-compatible LLM (Groq default), hashes the input for
   4-min dedup, parses `SEVERITY/title/body` + `[LAT°N, LON°E]` coord format.

Label-free context means **prompt injection via entity names is structurally
impossible** for this engine.

### Ask the Globe (on demand)

Natural-language Q&A. The frontend ships a ≤5 000-entity snapshot to
`/api/analysis/query`; the server runs a tool-use loop (max 5 iterations) with
four read-only tools: `get_entities_in_bbox`, `get_layer_stats`,
`get_entity_detail`, `find_correlated_events`. Labels are sanitized and wrapped
in `<label>` XML tags; the system prompt instructs the LLM to treat them as
untrusted metadata.

## Predictions

`src/predictions/` is a pluggable framework:

- `PredictionEngine` interface with `predict(observed): PredictionResult[]`.
- Registry of engines, each registered for specific layers.
- Every 5 s, observed positions are fed to each engine; results are written
  back to `entityStore` as entities with `classification: "predicted"`
  (rendered in orange via `predictionStyles.ts`).

Three built-in engines: aircraft trajectory linear extrapolation,
dark-vessel ghost-track, earthquake aftershock (Omori's law).

## Statistical anomaly engine (zero LLM cost)

Per-entity rolling 12-sample window of speed + heading. Z-score flagging at
3 σ; circular delta math for heading to handle 359° ↔ 1° wraparound. Flagged
entities get `classification: "anomaly"` (hot pink). A separate clustering
publisher groups nearby anomalies into alerts and checks for nearby jamming
zones to escalate severity.

## Rendering gotchas

- Cesium `requestRenderMode` is on. After any scene mutation from outside the
  render loop (toggling imagery, applying shaders), call
  `viewer.scene.requestRender()` or the change won't appear.
- GIBS imagery requires EPSG:3857. The EPSG:4326 WMTS endpoint from GIBS is
  broken.
