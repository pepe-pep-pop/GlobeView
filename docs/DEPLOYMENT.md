# Deployment

GlobeView is designed to run on a single always-on host. The reference
deployment is Docker Compose behind nginx.

## Docker Compose (recommended)

```bash
cp .env.example .env
# fill in keys — see README for the three required ones
docker compose up --build -d
```

This builds and runs two containers:

- **`server`** — Fastify on port 3001, aggregates all external feeds and
  exposes `/api/*` + `/sse` endpoints.
- **`web`** — nginx on port 5173, serves the built SPA and reverse-proxies
  `/api/` and `/sse/` to the server container.

SSE streams stay alive via `proxy_buffering off` and a long `proxy_read_timeout`.
`.env` is loaded at runtime via `env_file` and never baked into images.

### Updating

```bash
git pull
docker compose up --build -d
```

## Environment variables

See `.env.example` for the full list. Summary:

| Variable | Required? | Purpose |
|---|---|---|
| `VITE_MAPTILER_API_KEY` | yes | Terrain elevation |
| `FIRMS_MAP_KEY` | yes | Wildfire hotspots |
| `AISSTREAM_API_KEY` | yes | Maritime AIS WebSocket |
| `LLM_API_KEY` | optional | AI briefings + Ask the Globe |
| `LLM_BASE_URL` / `LLM_MODEL_ID` | optional | Non-Groq LLM provider |
| `CDSE_CLIENT_ID` / `CDSE_CLIENT_SECRET` | optional | Sentinel imagery |
| `EOG_ACCESS_TOKEN` | optional | VIIRS Boat Detection |
| `PORT` | optional | Server port (default 3001) |
| `ARCHIVE_ENABLED` | optional | Enable persistent SSE event archive (experimental) |
| `ARCHIVE_DB_PATH` | optional | Archive SQLite path (default `./archive.db`) |

## Persistent archive (experimental)

The server can log every SSE broadcast to a local SQLite database for later
replay. **Disabled by default.** To turn on:

```bash
cd server
npm install better-sqlite3
# add to .env:
#   ARCHIVE_ENABLED=1
```

The archive writes to `./archive.db` (configurable via `ARCHIVE_DB_PATH`).
Batched flushes every second, WAL mode. Expect roughly 100–500 MB per day
of archive size depending on which layers are active.

Note: this currently writes a raw event log only; structured per-feed
position tables and retention jobs are planned but not yet wired. See source
under `server/src/archive/` for the current schema.

## Reverse proxy / HTTPS

Two common patterns:

### 1. Public behind Caddy or nginx

Expose port 80/443, issue a Let's Encrypt cert, reverse proxy to the `web`
container on 5173. The included `nginx.conf` already handles SSE correctly;
your outer proxy needs:

```
proxy_buffering off;
proxy_read_timeout 24h;
```

for the `/sse/*` location.

### 2. Tailscale / Cloudflare Tunnel (personal use, no public port)

For a single-user home deployment, both options work without any port
forwarding:

- **Tailscale** — install on the host, enable HTTPS in your tailnet; access
  via `https://globeview.<tailnet>.ts.net`. Only machines on your tailnet
  can reach it.
- **Cloudflare Tunnel** — outbound connection from the host to Cloudflare's
  edge; map `globe.yourdomain.com` to `localhost:5173`. No inbound port,
  home IP stays hidden. Free.

## Hosting options

Free tiers that work (need a long-lived process + persistent disk):

- **Fly.io** — 3 shared-cpu-1x VMs + 3 GB volume free. Easiest deploy from
  Dockerfile; no sleep; SSE works. 3 GB volume is tight if you enable the
  archive.
- **Oracle Cloud Always Free** — 4-core ARM Ampere VM, 24 GB RAM, 200 GB
  disk. Most generous, but signup friction and occasional ARM capacity
  issues.

Free tiers that **don't** work:

- **Cloudflare Workers / Vercel / Netlify** — serverless/edge execution
  model. No long-lived process → can't hold the AIS WebSocket, can't run
  polling timers, can't fan out SSE producer-side. Fine for the frontend
  as a static SPA on Cloudflare Pages, but the server needs a real VM.
- **Render free** — sleeps after 15 min idle, which kills the feed
  aggregator.

Self-hosting on a small box (mini PC, Raspberry Pi 5) is also viable.
Idle power around 10 W; SQLite archive easily handles the workload on
NVMe storage.
