import type { FastifyInstance } from "fastify";
import { addClient } from "../lib/feedManager.js";
import { getCachedOmm } from "../feeds/celestrak.js";
import { getCachedFires } from "../feeds/firms.js";
import { getCachedQuakes } from "../feeds/usgs.js";
import { getCachedEvents } from "../feeds/gdelt.js";
import { getCachedVbd } from "../feeds/vbd.js";
import { getCachedOutages } from "../feeds/outages.js";
import { getCachedTfrs } from "../feeds/airspace.js";
import { getCachedFinancial } from "../feeds/financial.js";

export async function sseRoutes(app: FastifyInstance): Promise<void> {
  app.get("/sse/stream", async (request, reply) => {
    reply.raw.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });

    // Send cached satellite data immediately on connect
    const omm = getCachedOmm();
    if (omm.length > 0) {
      const payload = `event: satellites\ndata: ${JSON.stringify({ timestamp: Date.now(), omm })}\n\n`;
      reply.raw.write(payload);
    }

    // Send cached fire data immediately on connect (chunked)
    const fires = getCachedFires();
    if (fires.length > 0) {
      const CHUNK = 500;
      for (let i = 0; i < fires.length; i += CHUNK) {
        const payload = `event: fires\ndata: ${JSON.stringify({ timestamp: Date.now(), fires: fires.slice(i, i + CHUNK) })}\n\n`;
        reply.raw.write(payload);
      }
    }

    // Send cached earthquake data on connect
    const quakes = getCachedQuakes();
    if (quakes.length > 0) {
      const payload = `event: earthquakes\ndata: ${JSON.stringify({ timestamp: Date.now(), earthquakes: quakes })}\n\n`;
      reply.raw.write(payload);
    }

    // Send cached VBD data on connect (chunked)
    const vbd = getCachedVbd();
    if (vbd.length > 0) {
      const VBD_CHUNK = 500;
      for (let i = 0; i < vbd.length; i += VBD_CHUNK) {
        const payload = `event: vbd\ndata: ${JSON.stringify({ timestamp: Date.now(), vbd: vbd.slice(i, i + VBD_CHUNK) })}\n\n`;
        reply.raw.write(payload);
      }
    }

    // Send cached EONET events on connect
    const events = getCachedEvents();
    if (events.length > 0) {
      const payload = `event: events\ndata: ${JSON.stringify({ timestamp: Date.now(), events })}\n\n`;
      reply.raw.write(payload);
    }

    // Send cached outage data on connect
    const outages = getCachedOutages();
    if (outages.length > 0) {
      const payload = `event: outages\ndata: ${JSON.stringify({ timestamp: Date.now(), outages })}\n\n`;
      reply.raw.write(payload);
    }

    // Send cached airspace TFR data on connect
    const tfrs = getCachedTfrs();
    if (tfrs.length > 0) {
      const payload = `event: airspace\ndata: ${JSON.stringify({ timestamp: Date.now(), tfrs })}\n\n`;
      reply.raw.write(payload);
    }

    // Send cached financial/GDP data on connect
    const financial = getCachedFinancial();
    if (financial.length > 0) {
      const payload = `event: financial\ndata: ${JSON.stringify({ timestamp: Date.now(), financial })}\n\n`;
      reply.raw.write(payload);
    }

    // Keep-alive ping every 30s
    const keepAlive = setInterval(() => {
      try {
        reply.raw.write(": keepalive\n\n");
      } catch {
        clearInterval(keepAlive);
      }
    }, 30_000);

    const cleanup = addClient(reply);

    request.raw.on("close", () => {
      clearInterval(keepAlive);
      cleanup();
    });

    // Prevent Fastify from closing the response
    await reply.hijack();
  });
}
