-- GlobeView Phase 7 archive schema.
-- Opened with PRAGMA journal_mode = WAL; synchronous = NORMAL;

-- Raw SSE event log. Simplest form of archive: every broadcast lands here
-- as (ts, event, json). Sufficient for replay; per-feed position extraction
-- into the structured `positions` table comes in a later Phase 7 iteration.
CREATE TABLE IF NOT EXISTS raw_events (
  id    INTEGER PRIMARY KEY,
  ts    INTEGER NOT NULL,
  event TEXT    NOT NULL,
  data  TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_raw_events_event_ts ON raw_events(event, ts);

-- Structured position table. Planned but not yet populated by any feed.
-- See docs/plan-phase-7.md for per-feed normalization plan.
CREATE TABLE IF NOT EXISTS positions (
  id          INTEGER PRIMARY KEY,
  entity_id   TEXT    NOT NULL,
  layer       TEXT    NOT NULL,
  ts          INTEGER NOT NULL,
  lat         REAL    NOT NULL,
  lon         REAL    NOT NULL,
  alt         REAL,
  speed       REAL,
  heading     REAL,
  vrate       REAL,
  label       TEXT,
  classification TEXT,
  meta        TEXT
);
CREATE INDEX IF NOT EXISTS idx_positions_layer_ts  ON positions(layer, ts);
CREATE INDEX IF NOT EXISTS idx_positions_entity_ts ON positions(entity_id, ts);
CREATE INDEX IF NOT EXISTS idx_positions_ts_geo    ON positions(ts, lat, lon);

-- 1-min H3 rollups for long-range scrubber playback. Populated by retention job.
CREATE TABLE IF NOT EXISTS positions_1m (
  layer     TEXT    NOT NULL,
  bucket_ts INTEGER NOT NULL,
  h3_r5     TEXT    NOT NULL,
  count     INTEGER NOT NULL,
  sample    TEXT,
  PRIMARY KEY (layer, bucket_ts, h3_r5)
);

-- Briefings + anomaly clusters.
CREATE TABLE IF NOT EXISTS alerts (
  id       INTEGER PRIMARY KEY,
  ts       INTEGER NOT NULL,
  severity TEXT,
  title    TEXT,
  body     TEXT,
  region   TEXT,
  source   TEXT
);
CREATE INDEX IF NOT EXISTS idx_alerts_ts ON alerts(ts);
