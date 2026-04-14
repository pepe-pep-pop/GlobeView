import { broadcast } from "../lib/feedManager.js";
import { COUNTRY_CENTROIDS, COUNTRY_NAMES } from "../lib/countries.js";

const POLL_INTERVAL_MS = 5 * 60_000; // 5 minutes

// IODA (Internet Outage Detection and Analysis) API — Georgia Tech
// Query alerts from the last 2 hours, filter for critical-level country outages
const IODA_BASE = "https://api.ioda.inetintel.cc.gatech.edu/v2/outages/alerts";

let timer: ReturnType<typeof setInterval> | null = null;
let hasWarned = false;
let cachedOutages: OutageEntity[] = [];

/** Return cached outage data for new SSE clients. */
export function getCachedOutages(): OutageEntity[] {
  return cachedOutages;
}

interface IodaEntity {
  code: string;
  name: string;
  type: string;
  attrs?: { country_code?: string; country_name?: string };
}

interface IodaAlert {
  datasource: string;
  entity: IodaEntity;
  time: number;
  level: string;
  condition: string;
  value: number;
  historyValue: number;
  method: string;
}

interface IodaResponse {
  type: string;
  data?: IodaAlert[];
  error?: string | null;
}

interface OutageEntity {
  id: string;
  countryCode: string;
  countryName: string;
  lat: number;
  lon: number;
  signalLevel: number; // 0..1 normalized (0 = full outage/disruption)
  datasource: string;
}

/** Extract country alpha-2 code from an IODA alert. */
function extractCountryCode(alert: IodaAlert): string | null {
  // For country-type entities, the code itself may be a country code
  if (alert.entity.type === "country") {
    const code = alert.entity.code.toUpperCase();
    if (COUNTRY_CENTROIDS[code]) return code;
  }
  // Otherwise, look in attrs.country_code
  const cc = alert.entity.attrs?.country_code?.toUpperCase();
  if (cc && COUNTRY_CENTROIDS[cc]) return cc;
  return null;
}

async function poll(): Promise<void> {
  try {
    // Query the last 2 hours of alerts
    const now = Math.floor(Date.now() / 1000);
    const from = now - 2 * 3600;
    const url = `${IODA_BASE}?from=${from}&until=${now}&limit=200`;

    const res = await fetch(url);
    if (!res.ok) {
      console.warn(`[outages] HTTP ${res.status} from IODA API`);
      return;
    }

    const json = (await res.json()) as IodaResponse;
    if (json.error) {
      console.warn(`[outages] IODA API error: ${json.error}`);
      return;
    }

    const alerts = json.data ?? [];

    // Focus on critical-level alerts and aggregate by country
    const countrySignals = new Map<string, { worst: number; sources: string[] }>();

    for (const alert of alerts) {
      const cc = extractCountryCode(alert);
      if (!cc) continue;

      // Normalize signal: value / historyValue gives current health ratio
      // Lower ratio = worse outage. Clamp to [0, 1].
      const ratio =
        alert.historyValue > 0
          ? Math.max(0, Math.min(1, alert.value / alert.historyValue))
          : alert.level === "critical"
            ? 0.1
            : 0.5;

      const existing = countrySignals.get(cc);
      if (!existing) {
        countrySignals.set(cc, {
          worst: ratio,
          sources: [`${alert.datasource}:${alert.level}`],
        });
      } else {
        // Keep worst (lowest) signal per country
        if (ratio < existing.worst) existing.worst = ratio;
        const src = `${alert.datasource}:${alert.level}`;
        if (!existing.sources.includes(src)) existing.sources.push(src);
      }
    }

    const outages: OutageEntity[] = [];
    for (const [cc, info] of countrySignals) {
      // Only report countries with significant disruption (signal < 0.8)
      if (info.worst >= 0.8) continue;

      const centroid = COUNTRY_CENTROIDS[cc];
      if (!centroid) continue;

      outages.push({
        id: `outage:${cc}`,
        countryCode: cc,
        countryName: COUNTRY_NAMES[cc] ?? cc,
        lat: centroid[0],
        lon: centroid[1],
        signalLevel: info.worst,
        datasource: `ioda:${info.sources.join(",")}`,
      });
    }

    cachedOutages = outages;
    console.log(`[outages] ${outages.length} countries with internet disruptions`);
    broadcast("outages", { timestamp: Date.now(), outages });
    hasWarned = false;
  } catch (err) {
    if (!hasWarned) {
      console.warn("[outages] IODA API unreachable, will retry silently:", (err as Error).message);
      hasWarned = true;
    }
  }
}

export function startOutagesFeed(): void {
  if (timer) return;
  console.log("[outages] starting feed (IODA), polling every 5 min");
  poll(); // immediate first fetch
  timer = setInterval(poll, POLL_INTERVAL_MS);
}

export function stopOutagesFeed(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
