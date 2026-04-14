import type { FastifyReply } from "fastify";

export type SSEEventType =
  | "aircraft"
  | "satellites"
  | "earthquakes"
  | "fires"
  | "maritime"
  | "events"
  | "jamming"
  | "outages"
  | "airspace"
  | "financial"
  | "vbd"
  | "analysis_alert";

interface SSEClient {
  reply: FastifyReply;
  alive: boolean;
}

const clients = new Set<SSEClient>();

type ArchiveHook = (event: SSEEventType, data: unknown) => void;
let archiveHook: ArchiveHook | null = null;

/**
 * Register an archive hook. Called synchronously from broadcast() for every
 * event. Intended to be used by Phase 7 archive only; when no hook is
 * registered, broadcast() pays zero overhead.
 */
export function registerArchiveHook(hook: ArchiveHook): void {
  archiveHook = hook;
}

/** Register an SSE client. Returns a cleanup function. */
export function addClient(reply: FastifyReply): () => void {
  const client: SSEClient = { reply, alive: true };
  clients.add(client);
  return () => {
    client.alive = false;
    clients.delete(client);
  };
}

/** Broadcast an SSE event to all connected clients. */
export function broadcast(event: SSEEventType, data: unknown): void {
  if (archiveHook) archiveHook(event, data);
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of clients) {
    if (!client.alive) {
      clients.delete(client);
      continue;
    }
    try {
      client.reply.raw.write(payload);
    } catch {
      client.alive = false;
      clients.delete(client);
    }
  }
}

export function clientCount(): number {
  return clients.size;
}
