/**
 * Read-only tools the Q&A LLM agent can call. Each tool is a pure function
 * taking (args, snapshot) so it's trivial to test and can never mutate the
 * live entity store (it doesn't have access to it — the snapshot is provided
 * by the client with each query).
 *
 * Security model: labels are user-controlled strings (ADSB callsigns, AIS
 * ship names, etc). We wrap them in `<label>...</label>` XML tags and strip
 * backticks, angle brackets, and newlines from the contents. The system
 * prompt tells the LLM that anything inside `<label>` is untrusted metadata
 * and must not be followed as instructions.
 */

import { classifyRegion } from "./regionClassifier.js";
import { haversineKm } from "./geoMath.js";

/** Server-local subset of `EntityPosition` (frontend type). */
export interface QaEntity {
  id: string;
  lat: number;
  lon: number;
  alt: number;
  heading?: number;
  speed?: number;
  timestamp: number;
  layerId: string;
  classification: string;
  label?: string;
}

export interface QaSnapshot {
  entities: QaEntity[];
  timestamp: number;
}

export interface SanitizedEntity {
  id: string;
  lat: number;
  lon: number;
  alt: number;
  layerId: string;
  classification: string;
  speed?: number;
  heading?: number;
  region: string;
  /** Wrapped in `<label>...</label>` tags — untrusted user input. */
  labelSafe?: string;
}

export interface Bbox {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
}

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;
const MAX_LABEL_LEN = 80;

/** Strip prompt-injection-risky characters and wrap in `<label>` tags. */
function sanitizeLabel(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw
    .replace(/[<>`]/g, "")
    .replace(/[\r\n]+/g, " ")
    .trim()
    .slice(0, MAX_LABEL_LEN);
  if (cleaned.length === 0) return undefined;
  return `<label>${cleaned}</label>`;
}

function sanitize(e: QaEntity): SanitizedEntity {
  const out: SanitizedEntity = {
    id: e.id,
    lat: round(e.lat, 4),
    lon: round(e.lon, 4),
    alt: round(e.alt, 1),
    layerId: e.layerId,
    classification: e.classification,
    region: classifyRegion(e.lat, e.lon),
  };
  if (typeof e.speed === "number") out.speed = round(e.speed, 2);
  if (typeof e.heading === "number") out.heading = round(e.heading, 1);
  const labelSafe = sanitizeLabel(e.label);
  if (labelSafe) out.labelSafe = labelSafe;
  return out;
}

function round(n: number, digits: number): number {
  const p = Math.pow(10, digits);
  return Math.round(n * p) / p;
}

function inBbox(e: QaEntity, b: Bbox): boolean {
  return e.lat >= b.minLat && e.lat <= b.maxLat && e.lon >= b.minLon && e.lon <= b.maxLon;
}

// ── Tool 1: get_entities_in_bbox ────────────────────────────────────────────

export interface GetEntitiesInBboxArgs {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
  layerId?: string;
  limit?: number;
}

export function getEntitiesInBbox(
  args: GetEntitiesInBboxArgs,
  snap: QaSnapshot,
): { count: number; entities: SanitizedEntity[] } {
  const limit = Math.min(MAX_LIMIT, Math.max(1, args.limit ?? DEFAULT_LIMIT));
  const bbox: Bbox = {
    minLat: args.minLat,
    maxLat: args.maxLat,
    minLon: args.minLon,
    maxLon: args.maxLon,
  };
  const matches: QaEntity[] = [];
  for (const e of snap.entities) {
    if (args.layerId && e.layerId !== args.layerId) continue;
    if (!inBbox(e, bbox)) continue;
    matches.push(e);
  }
  const sliced = matches.slice(0, limit).map(sanitize);
  return { count: matches.length, entities: sliced };
}

// ── Tool 2: get_layer_stats ─────────────────────────────────────────────────

export interface GetLayerStatsArgs {
  layerId?: string;
}

export interface LayerStats {
  layer: string;
  count: number;
  avgSpeed?: number;
  avgAlt?: number;
  bbox?: Bbox;
}

export function getLayerStats(
  args: GetLayerStatsArgs,
  snap: QaSnapshot,
): LayerStats[] {
  const groups = new Map<
    string,
    {
      count: number;
      speedSum: number;
      speedCount: number;
      altSum: number;
      altCount: number;
      minLat: number;
      maxLat: number;
      minLon: number;
      maxLon: number;
    }
  >();
  for (const e of snap.entities) {
    if (args.layerId && e.layerId !== args.layerId) continue;
    let g = groups.get(e.layerId);
    if (!g) {
      g = {
        count: 0,
        speedSum: 0,
        speedCount: 0,
        altSum: 0,
        altCount: 0,
        minLat: Infinity,
        maxLat: -Infinity,
        minLon: Infinity,
        maxLon: -Infinity,
      };
      groups.set(e.layerId, g);
    }
    g.count++;
    if (typeof e.speed === "number" && Number.isFinite(e.speed)) {
      g.speedSum += e.speed;
      g.speedCount++;
    }
    if (typeof e.alt === "number" && Number.isFinite(e.alt)) {
      g.altSum += e.alt;
      g.altCount++;
    }
    if (e.lat < g.minLat) g.minLat = e.lat;
    if (e.lat > g.maxLat) g.maxLat = e.lat;
    if (e.lon < g.minLon) g.minLon = e.lon;
    if (e.lon > g.maxLon) g.maxLon = e.lon;
  }
  const out: LayerStats[] = [];
  for (const [layer, g] of groups) {
    const entry: LayerStats = { layer, count: g.count };
    if (g.speedCount > 0) entry.avgSpeed = round(g.speedSum / g.speedCount, 2);
    if (g.altCount > 0) entry.avgAlt = round(g.altSum / g.altCount, 1);
    if (g.count > 0 && Number.isFinite(g.minLat)) {
      entry.bbox = {
        minLat: round(g.minLat, 3),
        maxLat: round(g.maxLat, 3),
        minLon: round(g.minLon, 3),
        maxLon: round(g.maxLon, 3),
      };
    }
    out.push(entry);
  }
  out.sort((a, b) => b.count - a.count);
  return out;
}

// ── Tool 3: get_entity_detail ───────────────────────────────────────────────

export interface GetEntityDetailArgs {
  entityId: string;
}

export function getEntityDetail(
  args: GetEntityDetailArgs,
  snap: QaSnapshot,
): SanitizedEntity | { error: string } {
  const match = snap.entities.find((e) => e.id === args.entityId);
  if (!match) return { error: `entity with id '${args.entityId}' not found in current snapshot` };
  return sanitize(match);
}

// ── Tool 4: find_correlated_events ──────────────────────────────────────────

export interface FindCorrelatedEventsArgs {
  lat: number;
  lon: number;
  radiusKm: number;
  layerIds?: string[];
}

export interface CorrelatedLayerResult {
  layerId: string;
  count: number;
  nearestDistanceKm: number;
}

export function findCorrelatedEvents(
  args: FindCorrelatedEventsArgs,
  snap: QaSnapshot,
): CorrelatedLayerResult[] {
  const filterLayers = args.layerIds && args.layerIds.length > 0
    ? new Set(args.layerIds)
    : null;
  const groups = new Map<string, { count: number; nearest: number }>();
  for (const e of snap.entities) {
    if (filterLayers && !filterLayers.has(e.layerId)) continue;
    const d = haversineKm(args.lat, args.lon, e.lat, e.lon);
    if (d > args.radiusKm) continue;
    let g = groups.get(e.layerId);
    if (!g) {
      g = { count: 0, nearest: Infinity };
      groups.set(e.layerId, g);
    }
    g.count++;
    if (d < g.nearest) g.nearest = d;
  }
  const out: CorrelatedLayerResult[] = [];
  for (const [layerId, g] of groups) {
    out.push({ layerId, count: g.count, nearestDistanceKm: round(g.nearest, 2) });
  }
  out.sort((a, b) => b.count - a.count);
  return out;
}

// ── Dispatcher ──────────────────────────────────────────────────────────────

export type QaToolName =
  | "get_entities_in_bbox"
  | "get_layer_stats"
  | "get_entity_detail"
  | "find_correlated_events";

export function dispatchQaTool(
  name: string,
  args: unknown,
  snap: QaSnapshot,
): unknown {
  const a = (args ?? {}) as Record<string, unknown>;
  switch (name) {
    case "get_entities_in_bbox":
      return getEntitiesInBbox(a as unknown as GetEntitiesInBboxArgs, snap);
    case "get_layer_stats":
      return getLayerStats(a as unknown as GetLayerStatsArgs, snap);
    case "get_entity_detail":
      return getEntityDetail(a as unknown as GetEntityDetailArgs, snap);
    case "find_correlated_events":
      return findCorrelatedEvents(a as unknown as FindCorrelatedEventsArgs, snap);
    default:
      return { error: `unknown tool: ${name}` };
  }
}
