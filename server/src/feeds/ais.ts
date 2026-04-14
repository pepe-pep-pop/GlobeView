import WebSocket from "ws";
import { broadcast } from "../lib/feedManager.js";

const BROADCAST_INTERVAL_MS = 10_000; // send delta every 10s
const VESSEL_TTL_MS = 60 * 1000; // prune vessels not seen in 60s
const MAX_VESSELS = 2000; // cap to keep rendering smooth

interface VesselPosition {
  mmsi: number;
  lat: number;
  lon: number;
  sog: number; // speed over ground (knots)
  cog: number; // course over ground (degrees)
  name?: string;
  shipType?: number;
  lastSeen: number; // epoch ms
}

let ws: WebSocket | null = null;
const vesselMap = new Map<number, VesselPosition>();
let batchTimer: ReturnType<typeof setInterval> | null = null;

function pruneAndBroadcast(): void {
  const now = Date.now();

  // Prune stale vessels
  for (const [mmsi, v] of vesselMap) {
    if (now - v.lastSeen > VESSEL_TTL_MS) {
      vesselMap.delete(mmsi);
    }
  }

  if (vesselMap.size === 0) return;

  // Send full snapshot — client replaces maritime layer entirely
  const vessels = Array.from(vesselMap.values());

  console.log(`[ais] snapshot: ${vessels.length} vessels`);

  broadcast("maritime", {
    timestamp: now,
    vessels,
  });
}

function connect(apiKey: string): void {
  try {
    ws = new WebSocket("wss://stream.aisstream.io/v0/stream");
  } catch (err) {
    console.warn("[ais] WebSocket constructor failed:", (err as Error).message);
    return;
  }

  ws.on("open", () => {
    console.log("[ais] WebSocket connected");
    ws!.send(
      JSON.stringify({
        APIKey: apiKey,
        BoundingBoxes: [[[-90, -180], [90, 180]]], // global
        FilterMessageTypes: ["PositionReport"],
      }),
    );
  });

  ws.on("message", (data: WebSocket.RawData) => {
    try {
      const msg = JSON.parse(String(data));
      const pos = msg?.Message?.PositionReport;
      const meta = msg?.MetaData;
      if (!pos || pos.Latitude == null || pos.Longitude == null) return;

      const mmsi = meta?.MMSI ?? 0;

      // Hard cap: if at capacity and this is a new vessel, skip it
      if (!vesselMap.has(mmsi) && vesselMap.size >= MAX_VESSELS) {
        return;
      }

      vesselMap.set(mmsi, {
        mmsi,
        lat: pos.Latitude,
        lon: pos.Longitude,
        sog: pos.Sog ?? 0,
        cog: pos.Cog ?? 0,
        name: meta?.ShipName?.trim(),
        shipType: meta?.ShipType,
        lastSeen: Date.now(),
      });

    } catch {
      // skip malformed messages
    }
  });

  ws.on("error", (err: Error) => {
    console.warn("[ais] WebSocket error:", err.message);
  });

  ws.on("close", () => {
    console.warn("[ais] WebSocket closed, reconnecting in 10s");
    ws = null;
    setTimeout(() => {
      const key = process.env.AISSTREAM_API_KEY;
      if (key) connect(key);
    }, 10_000);
  });
}

export function startAisFeed(): void {
  const apiKey = process.env.AISSTREAM_API_KEY;
  if (!apiKey) {
    console.warn("[ais] AISSTREAM_API_KEY not set — maritime layer disabled");
    return;
  }
  console.log("[ais] starting feed");
  connect(apiKey);
  batchTimer = setInterval(pruneAndBroadcast, BROADCAST_INTERVAL_MS);
}

export function stopAisFeed(): void {
  if (ws) {
    ws.close();
    ws = null;
  }
  if (batchTimer) {
    clearInterval(batchTimer);
    batchTimer = null;
  }
}
