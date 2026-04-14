import Fastify from "fastify";
import cors from "@fastify/cors";
import { healthRoutes } from "./routes/health.js";
import { sseRoutes } from "./routes/sse.js";
import { startAdsbFeed } from "./feeds/adsb.js";
import { startCelestrakFeed } from "./feeds/celestrak.js";
import { startUsgsFeed } from "./feeds/usgs.js";
import { startFirmsFeed } from "./feeds/firms.js";
import { startAisFeed } from "./feeds/ais.js";
import { startGdeltFeed } from "./feeds/gdelt.js";
import { startOutagesFeed } from "./feeds/outages.js";
import { startAirspaceFeed } from "./feeds/airspace.js";
import { startFinancialFeed } from "./feeds/financial.js";
import { startVbdFeed } from "./feeds/vbd.js";
import { sentinelRoutes, checkSentinelEnv } from "./feeds/sentinel.js";
import { analysisRoutes } from "./routes/analysis.js";
import { qaRoutes } from "./routes/qa.js";
import { historyRoutes } from "./routes/history.js";
import { initArchive } from "./archive/init.js";

const PORT = parseInt(process.env.PORT ?? "3001", 10);

const app = Fastify({ logger: false });

await app.register(cors, { origin: true });
await app.register(healthRoutes);
await app.register(sseRoutes);
await app.register(sentinelRoutes);
await app.register(analysisRoutes);
await app.register(qaRoutes);
await app.register(historyRoutes);

checkSentinelEnv(); // warn if CDSE credentials are missing (non-blocking)
await initArchive(); // Phase 7: no-op unless ARCHIVE_ENABLED=1
startAdsbFeed(); // also computes jamming zones
startCelestrakFeed();
startUsgsFeed();
startFirmsFeed(); // requires FIRMS_MAP_KEY env var
startAisFeed(); // requires AISSTREAM_API_KEY env var
startGdeltFeed();
startOutagesFeed();
startAirspaceFeed();
startFinancialFeed();
startVbdFeed();

try {
  await app.listen({ port: PORT, host: "0.0.0.0" });
  console.log(`[server] listening on http://localhost:${PORT}`);
} catch (err) {
  console.error("[server] failed to start:", err);
  process.exit(1);
}
