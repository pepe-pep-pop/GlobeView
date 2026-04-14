import { broadcast } from "../lib/feedManager.js";
import { COUNTRY_CENTROIDS, COUNTRY_NAMES, ALPHA3_TO_ALPHA2 } from "../lib/countries.js";

const POLL_INTERVAL_MS = 6 * 60 * 60_000; // 6 hours

// World Bank API for GDP per capita (current US$)
// Try MRV=1 first; if it returns 0 usable records, fall back to explicit date years.
const WB_BASE =
  "https://api.worldbank.org/v2/country/all/indicator/NY.GDP.PCAP.CD?format=json&per_page=300";

let timer: ReturnType<typeof setInterval> | null = null;
let cachedFinancial: GdpEntity[] = [];

/** Return cached financial data for new SSE clients. */
export function getCachedFinancial(): GdpEntity[] {
  return cachedFinancial;
}

interface WBRecord {
  country: { id: string; value: string };
  countryiso3code?: string;
  value: number | null;
  date: string;
}

/** Format a number as USD with commas, no decimals. */
function formatUSD(value: number): string {
  return "$" + Math.round(value).toLocaleString("en-US");
}

interface GdpEntity {
  id: string;
  countryCode: string;
  countryName: string;
  lat: number;
  lon: number;
  gdp: number;
  gdpFormatted: string;
  year: string;
}

/** Parse World Bank response into GdpEntity[]. Returns empty array on parse failure. */
function parseRecords(json: unknown): GdpEntity[] {
  // Response format: [{ page, pages, per_page, total }, [records...]]
  if (!Array.isArray(json) || json.length < 2) return [];

  const records = json[1] as WBRecord[] | null;
  if (!Array.isArray(records)) return [];

  const entities: GdpEntity[] = [];

  for (const rec of records) {
    if (rec.value == null) continue;

    // countryiso3code is at the top level of each WB record
    const alpha3 = rec.countryiso3code ?? "";
    if (!alpha3) continue;

    const alpha2 = ALPHA3_TO_ALPHA2[alpha3];
    if (!alpha2) continue;

    const centroid = COUNTRY_CENTROIDS[alpha2];
    if (!centroid) continue;

    const gdpFormatted = formatUSD(rec.value);
    entities.push({
      id: `gdp:${alpha2}`,
      countryCode: alpha2,
      countryName: COUNTRY_NAMES[alpha2] ?? rec.country.value,
      lat: centroid[0],
      lon: centroid[1],
      gdp: rec.value,
      gdpFormatted,
      year: rec.date,
    });
  }

  return entities;
}

async function fetchWithUrl(url: string, label: string): Promise<GdpEntity[]> {
  const res = await fetch(url);
  if (!res.ok) {
    console.warn(`[financial] HTTP ${res.status} from World Bank API (${label})`);
    return [];
  }
  const json: unknown = await res.json();
  return parseRecords(json);
}

async function poll(): Promise<void> {
  try {
    // Strategy 1: MRV=1 (most recent value per country)
    let entities = await fetchWithUrl(`${WB_BASE}&MRV=1`, "MRV=1");

    // Strategy 2: explicit recent years if MRV=1 yields too few results
    if (entities.length < 10) {
      const currentYear = new Date().getFullYear();
      for (let year = currentYear - 1; year >= currentYear - 4; year--) {
        console.log(`[financial] MRV=1 returned ${entities.length} countries, trying date=${year}`);
        entities = await fetchWithUrl(`${WB_BASE}&date=${year}`, `date=${year}`);
        if (entities.length >= 10) break;
      }
    }

    // Strategy 3: request multiple pages if per_page=300 wasn't enough
    if (entities.length < 10) {
      console.log("[financial] trying page 2...");
      const page2 = await fetchWithUrl(`${WB_BASE}&MRV=1&page=2`, "MRV=1 page 2");
      entities = [...entities, ...page2];
    }

    cachedFinancial = entities;
    console.log(`[financial] ${entities.length} countries with GDP data`);
    broadcast("financial", { timestamp: Date.now(), financial: entities });
  } catch (err) {
    console.warn("[financial] poll error:", (err as Error).message);
  }
}

export function startFinancialFeed(): void {
  if (timer) return;
  console.log("[financial] starting feed, polling every 6 hours");
  poll(); // immediate first fetch
  timer = setInterval(poll, POLL_INTERVAL_MS);
}

export function stopFinancialFeed(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
