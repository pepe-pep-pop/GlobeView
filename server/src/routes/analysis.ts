import type { FastifyInstance } from "fastify";
import { createHash, randomUUID } from "node:crypto";
import { callLLM } from "../analysis/llmClient.js";
import { SYSTEM_PROMPT, buildUserMessage } from "../analysis/prompts.js";
import { get as cacheGet, set as cacheSet } from "../analysis/cache.js";
import type { BriefingResult, ReducedContext, CellStats } from "../analysis/types.js";
import { broadcast } from "../lib/feedManager.js";

interface BriefRequestBody {
  context: ReducedContext;
}

function hashContext(ctx: ReducedContext): string {
  // Stable stringify isn't critical here since the frontend reducer
  // produces deterministic field order, but we still canonicalize top level.
  const canonical = JSON.stringify({
    totalEntities: ctx.totalEntities,
    layerSummary: ctx.layerSummary,
    flaggedCells: ctx.flaggedCells.map((c) => ({
      h3: c.h3,
      count: c.count,
      layerCounts: c.layerCounts,
    })),
  });
  return createHash("sha256").update(canonical).digest("hex");
}

function computeAffectedRegion(cells: CellStats[]):
  | { minLat: number; maxLat: number; minLon: number; maxLon: number }
  | undefined {
  if (cells.length === 0) return undefined;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const c of cells) {
    if (c.centerLat < minLat) minLat = c.centerLat;
    if (c.centerLat > maxLat) maxLat = c.centerLat;
    if (c.centerLon < minLon) minLon = c.centerLon;
    if (c.centerLon > maxLon) maxLon = c.centerLon;
  }
  // Pad a little so rectangles don't collapse to a point
  const latPad = 0.5;
  const lonPad = 0.5;
  return {
    minLat: minLat - latPad,
    maxLat: maxLat + latPad,
    minLon: minLon - lonPad,
    maxLon: maxLon + lonPad,
  };
}

function collectAffectedLayers(cells: CellStats[]): string[] {
  const set = new Set<string>();
  for (const c of cells) {
    for (const k of Object.keys(c.layerCounts)) set.add(k);
  }
  return Array.from(set);
}

function parseSeverity(raw: string): "info" | "warning" | "critical" {
  const up = raw.trim().toUpperCase();
  if (up.includes("CRITICAL")) return "critical";
  if (up.includes("WARNING")) return "warning";
  return "info";
}

function parseLLMOutput(text: string): {
  severity: "info" | "warning" | "critical";
  title: string;
  body: string;
} {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
  if (lines.length === 0) {
    return { severity: "info", title: "No analysis", body: "LLM returned empty output." };
  }
  let severity: "info" | "warning" | "critical" = "info";
  let idx = 0;
  const firstLine = lines[0] ?? "";
  if (/^severity\s*:/i.test(firstLine)) {
    severity = parseSeverity(firstLine.replace(/^severity\s*:/i, ""));
    idx = 1;
  }
  const title = lines[idx] ?? "Situation briefing";
  const body = lines.slice(idx + 1).join(" ") || title;
  return { severity, title: title.slice(0, 200), body };
}

export async function analysisRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Body: BriefRequestBody }>("/api/analysis/brief", async (request, reply) => {
    const body = request.body;
    if (!body || !body.context || !Array.isArray(body.context.flaggedCells)) {
      reply.code(400);
      return { error: "missing or invalid 'context' in request body" };
    }

    const ctx = body.context;
    const hashKey = hashContext(ctx);

    // Dedup: if this exact context was analyzed recently, return cached.
    const cached = cacheGet(hashKey);
    if (cached) {
      return { result: cached, cached: true };
    }

    try {
      const { text } = await callLLM(SYSTEM_PROMPT, buildUserMessage(ctx));
      const { severity, title, body: reportBody } = parseLLMOutput(text);

      const result: BriefingResult = {
        id: randomUUID(),
        engineId: "briefing-v1",
        timestamp: Date.now(),
        severity,
        title,
        body: reportBody,
        affectedLayerIds: collectAffectedLayers(ctx.flaggedCells),
        affectedRegion: computeAffectedRegion(ctx.flaggedCells),
      };

      cacheSet(hashKey, result);
      broadcast("analysis_alert", { result });
      return { result, cached: false };
    } catch (err) {
      const message = (err as Error).message ?? "unknown error";
      console.error("[analysis] brief failed:", message);
      const fallback: BriefingResult = {
        id: randomUUID(),
        engineId: "briefing-v1",
        timestamp: Date.now(),
        severity: "info",
        title: "Analysis unavailable",
        body: "LLM provider error — will retry next cycle",
        affectedLayerIds: [],
      };
      reply.code(500);
      return { result: fallback, error: message };
    }
  });
}
