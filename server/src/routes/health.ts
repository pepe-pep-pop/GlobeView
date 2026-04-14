import type { FastifyInstance } from "fastify";
import { clientCount } from "../lib/feedManager.js";

export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/health", async () => ({
    status: "ok",
    clients: clientCount(),
    uptime: process.uptime(),
  }));
}
