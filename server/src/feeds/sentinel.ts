import type { FastifyInstance } from "fastify";

// ── OAuth2 token management ─────────────────────────────────────────────────

const TOKEN_URL =
  "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token";
const STAC_SEARCH_URL =
  "https://catalogue.dataspace.copernicus.eu/stac/search";
const WMS_BASE = "https://sh.dataspace.copernicus.eu/ogc/v1/wms";

let cachedToken: string | null = null;
let tokenExpiresAt = 0;

async function getAccessToken(): Promise<string> {
  const clientId = process.env.CDSE_CLIENT_ID;
  const clientSecret = process.env.CDSE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("CDSE_CLIENT_ID / CDSE_CLIENT_SECRET not configured");
  }

  // Refresh 60s before actual expiry
  if (cachedToken && Date.now() < tokenExpiresAt - 60_000) {
    return cachedToken;
  }

  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: clientId,
    client_secret: clientSecret,
  });

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`[sentinel] token request failed: ${res.status} ${text}`);
  }

  const json = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = json.access_token;
  tokenExpiresAt = Date.now() + json.expires_in * 1000;
  console.log("[sentinel] obtained access token");
  return cachedToken;
}

// ── STAC search ─────────────────────────────────────────────────────────────

interface StacFeature {
  id: string;
  properties: {
    datetime?: string;
    "eo:cloud_cover"?: number;
    [key: string]: unknown;
  };
  bbox?: number[];
  assets?: {
    thumbnail?: { href: string };
    [key: string]: unknown;
  };
}

interface StacSearchResponse {
  type: string;
  features: StacFeature[];
}

interface TileMetadata {
  id: string;
  datetime: string | null;
  cloudCover: number | null;
  thumbnailUrl: string | null;
  bbox: number[] | null;
}

const COLLECTION_MAP: Record<string, string> = {
  optical: "sentinel-2-l2a",
  sar: "sentinel-1-grd",
};

async function searchStac(
  bbox: number[],
  type: "optical" | "sar",
  days: number,
): Promise<TileMetadata[]> {
  const token = await getAccessToken();
  const now = new Date();
  const from = new Date(now.getTime() - days * 86_400_000);
  const datetime = `${from.toISOString()}/${now.toISOString()}`;

  const collection = COLLECTION_MAP[type];
  if (!collection) throw new Error(`Unknown sentinel type: ${type}`);

  const body = {
    collections: [collection],
    bbox,
    datetime,
    limit: 20,
    sortby: [{ field: "properties.datetime", direction: "desc" }],
  };

  const res = await fetch(STAC_SEARCH_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`[sentinel] STAC search failed: ${res.status} ${text}`);
  }

  const data = (await res.json()) as StacSearchResponse;

  return data.features.map((f) => ({
    id: f.id,
    datetime: f.properties.datetime ?? null,
    cloudCover: (f.properties["eo:cloud_cover"] as number) ?? null,
    thumbnailUrl: f.assets?.thumbnail?.href ?? null,
    bbox: f.bbox ?? null,
  }));
}

// ── Fastify route registration ──────────────────────────────────────────────

export async function sentinelRoutes(app: FastifyInstance): Promise<void> {
  app.get<{
    Querystring: { bbox: string; type?: string; days?: string };
  }>("/api/sentinel/search", async (request, reply) => {
    const { bbox: bboxStr, type = "optical", days = "30" } = request.query;

    if (!bboxStr) {
      return reply.status(400).send({ error: "bbox query parameter is required (west,south,east,north)" });
    }

    const bbox = bboxStr.split(",").map(Number);
    if (bbox.length !== 4 || bbox.some(Number.isNaN)) {
      return reply.status(400).send({ error: "bbox must be 4 comma-separated numbers" });
    }

    if (type !== "optical" && type !== "sar") {
      return reply.status(400).send({ error: "type must be 'optical' or 'sar'" });
    }

    const daysNum = parseInt(days, 10);
    if (Number.isNaN(daysNum) || daysNum < 1 || daysNum > 365) {
      return reply.status(400).send({ error: "days must be between 1 and 365" });
    }

    try {
      const tiles = await searchStac(bbox, type, daysNum);
      return { tiles };
    } catch (err) {
      console.error("[sentinel] search error:", (err as Error).message);
      return reply.status(502).send({ error: "Sentinel catalog search failed" });
    }
  });

  app.get<{
    Querystring: { productId: string };
  }>("/api/sentinel/wmts-url", async (request, reply) => {
    const { productId } = request.query;

    if (!productId) {
      return reply.status(400).send({ error: "productId query parameter is required" });
    }

    // The Sentinel Hub WMS endpoint requires an instance ID configured in
    // the Copernicus Dashboard. We return a templated URL that the frontend
    // will use with CesiumJS WebMapServiceImageryProvider.
    const instanceId = process.env.CDSE_SH_INSTANCE_ID ?? "";
    const wmsUrl = `${WMS_BASE}/${instanceId}`;

    return {
      productId,
      wmsUrl,
      // CesiumJS WMS layer name — TRUE_COLOR is the most common default
      layers: "TRUE_COLOR",
      note: instanceId
        ? undefined
        : "CDSE_SH_INSTANCE_ID not set — configure a Sentinel Hub instance in the Copernicus Dashboard",
    };
  });
}

// ── Startup check ───────────────────────────────────────────────────────────

export function checkSentinelEnv(): void {
  if (!process.env.CDSE_CLIENT_ID || !process.env.CDSE_CLIENT_SECRET) {
    console.warn(
      "[sentinel] CDSE_CLIENT_ID / CDSE_CLIENT_SECRET not set — Sentinel endpoints will fail until configured",
    );
  }
}
