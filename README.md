# GlobeView

**A real-time 3D intelligence globe. Free. Open source. Runs on your laptop.**

Watch the planet breathe. Military aircraft, satellites in orbit, ships at sea,
wildfires, earthquakes, GPS jamming zones, internet blackouts — all live, all on
one globe, with an AI analyst that tells you what's happening and answers your
questions in plain English.

No subscription. No login. No commercial SIGINT platform bill. Just a browser,
a few free API keys, and a planet that never stops moving.

---

## What you get out of the box

### 12 live data layers, streaming in real time

| | Layer | Source | Refresh |
|---|---|---|---|
| ✈️ | Military aircraft | ADSB.lol | 5 s |
| 🛰️ | Satellites | CelesTrak + SGP4 propagation | 30 min fetch, 1 Hz propagation |
| 🌊 | Maritime vessels | aisstream.io WebSocket | 10 s (2 K cap) |
| 🔥 | Wildfire hotspots | NASA FIRMS | 10 min |
| 🌋 | Earthquakes (M 2.5+) | USGS | 60 s |
| 🌪️ | Natural events | NASA EONET | 5 min |
| 📡 | GPS jamming zones | Derived from ADS-B NIC/NACp | 5 s |
| 🌐 | Internet outages | IODA (Georgia Tech) | 5 min |
| 🚫 | Airspace restrictions | FAA TFR | 10 min |
| 💰 | GDP per capita | World Bank | 6 h |
| 🚢 | Night-time boat detection | NOAA/EOG VIIRS | 6 h |
| 🏙️ | Night lights imagery | NASA GIBS VIIRS | imagery layer |

### Intelligence layered on top

- 🧠 **AI Situation Reports** — every 5 minutes, an LLM analyzes the entity
  store and writes a human-readable briefing with severity badges and
  clickable coordinates that fly the camera there.
- 💬 **Ask the Globe** — type a question in plain English
  ("where's the unusual activity in the Mediterranean?"). The agent queries
  the live data via tool calls and answers with grounded coordinates.
- ⚠️ **Statistical Anomaly Detection** — rolling z-scores on every aircraft
  and ship flag abnormal speed, heading, or vertical-rate changes. Anomalies
  glow hot pink. Near a jamming zone? It escalates to critical. Zero LLM cost.
- 📈 **Aircraft trajectory prediction** — extrapolated at +30 s / +60 s / +120 s.
- 🛳️ **Dark vessel detector** — flags AIS transmission gaps, draws ghost tracks.
- 🌊 **Aftershock estimator** — Omori's-law aftershock counts for M 5.0+ quakes.

### Visual filters

- 🟢 **NVG** night-vision shader
- 🔴 **FLIR** thermal shader
- 📺 **CRT scanlines** because why not

### Time

- 📅 **Historical time-travel** — pick a date, the globe repopulates with
  earthquakes, fires, and events from that day. Imagery swaps to the
  matching MODIS/VIIRS layer.
- 🎥 **Session recording** — hit REC, stop, get a JSON replay of everything
  that happened.

### Export

PNG screenshot, GeoJSON, KML (with per-layer folders), and session JSON.

---

## Quick start

You need two terminals — a Fastify backend aggregating feeds, and a Vite
frontend rendering the globe.

```bash
git clone <your-fork-url> GlobeView
cd GlobeView

npm install
cd server && npm install && cd ..

cp .env.example .env
# Open .env and fill in the three free API keys below.
```

**Required free keys** (all instant signup, no credit card):

| Key | Where | What for |
|---|---|---|
| `VITE_MAPTILER_API_KEY` | https://cloud.maptiler.com/account/keys/ | Terrain elevation |
| `FIRMS_MAP_KEY` | https://firms.modaps.eosdis.nasa.gov/api/area/ | Wildfire hotspots |
| `AISSTREAM_API_KEY` | https://aisstream.io | Maritime AIS |

**Optional keys** (the app runs without these; the matching layers just stay
empty):

| Key | Unlocks |
|---|---|
| `LLM_API_KEY` | AI briefings + Ask the Globe (free at https://console.groq.com) |
| `CDSE_CLIENT_ID` / `CDSE_CLIENT_SECRET` | Sentinel-1 / Sentinel-2 imagery |
| `EOG_ACCESS_TOKEN` | VIIRS Boat Detection |

Then run both halves:

```bash
# Terminal 1 — backend on :3001
cd server && npm run dev

# Terminal 2 — frontend on :5173
npm run dev
```

Open http://localhost:5173. Globe should spin up within a few seconds; aircraft
and earthquakes will populate first, satellites within 30 seconds, AIS as soon
as the WebSocket handshakes.

---

## One-command Docker deploy

```bash
cp .env.example .env
# fill in keys
docker compose up --build
# → http://localhost:5173
```

`docker-compose.yml` builds two images:

- `server` — Fastify backend (feed aggregation + AI routes)
- `web` — nginx serving the built SPA and reverse-proxying `/api/` and `/sse/`

SSE streams stay alive via `proxy_buffering off` and a long read timeout.
Secrets live in `.env` at runtime, never baked into images.

---

## Learn more

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — how the data pipeline works,
  from external API to globe pixel, and why the LOD renderer scales to 10 K+
  live entities.
- [docs/LAYERS.md](docs/LAYERS.md) — every data source, its license, and what
  you can do with the data.
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — Docker, reverse proxy, env, and
  self-hosting on a cheap always-on box.

---

## Built with

CesiumJS · React 19 · TypeScript (strict) · Fastify · Zustand · satellite.js ·
H3 · Vite

All dependencies are permissively licensed (MIT / Apache 2.0).

---

## License

MIT — see [LICENSE](LICENSE).

Data source attributions (NASA, USGS, ESA, FAA, World Bank, etc.) are displayed
in-app and listed in [docs/LAYERS.md](docs/LAYERS.md).

---

# GlobeView

**Un globo 3D di intelligence in tempo reale. Gratuito. Open source. Gira sul tuo portatile.**

Guarda il pianeta respirare. Aerei militari, satelliti in orbita, navi in mare,
incendi, terremoti, zone di jamming GPS, blackout di internet — tutto live, tutto
su un unico globo, con un analista AI che ti dice cosa sta succedendo e risponde
alle tue domande in linguaggio naturale.

Nessun abbonamento. Nessun login. Nessuna bolletta da piattaforma SIGINT
commerciale. Solo un browser, alcune API key gratuite e un pianeta che non smette
mai di muoversi.

---

## Cosa ottieni subito

### 12 livelli di dati live, in streaming in tempo reale

| | Livello | Fonte | Aggiornamento |
|---|---|---|---|
| ✈️ | Aerei militari | ADSB.lol | 5 s |
| 🛰️ | Satelliti | CelesTrak + propagazione SGP4 | fetch ogni 30 min, propagazione 1 Hz |
| 🌊 | Navi | WebSocket aisstream.io | 10 s (limite 2.000) |
| 🔥 | Incendi | NASA FIRMS | 10 min |
| 🌋 | Terremoti (M 2.5+) | USGS | 60 s |
| 🌪️ | Eventi naturali | NASA EONET | 5 min |
| 📡 | Zone di jamming GPS | Derivato da ADS-B NIC/NACp | 5 s |
| 🌐 | Blackout internet | IODA (Georgia Tech) | 5 min |
| 🚫 | Restrizioni dello spazio aereo | FAA TFR | 10 min |
| 💰 | PIL pro capite | Banca Mondiale | 6 h |
| 🚢 | Rilevamento navi notturno | NOAA/EOG VIIRS | 6 h |
| 🏙️ | Immagini luci notturne | NASA GIBS VIIRS | livello immagini |

### Intelligence sopra i dati

- 🧠 **Report di situazione AI** — ogni 5 minuti un LLM analizza l'entity store
  e scrive un briefing leggibile con badge di severità e coordinate cliccabili
  che portano la camera sul punto.
- 💬 **Chiedi al globo** — scrivi una domanda in linguaggio naturale
  ("dov'è l'attività insolita nel Mediterraneo?"). L'agente interroga i dati
  live con tool call e risponde con coordinate fondate sui dati.
- ⚠️ **Rilevamento anomalie statistiche** — z-score rolling su ogni aereo e nave
  segnalano variazioni anomale di velocità, rotta o rateo verticale. Le anomalie
  brillano di rosa acceso. Vicino a una zona di jamming? Diventa critico.
  Costo LLM zero.
- 📈 **Previsione traiettorie aerei** — estrapolate a +30 s / +60 s / +120 s.
- 🛳️ **Rilevatore di navi oscure** — segnala buchi nelle trasmissioni AIS e
  disegna tracce fantasma.
- 🌊 **Stimatore di repliche** — conteggio delle repliche secondo la legge di
  Omori per terremoti M 5.0+.

### Filtri visivi

- 🟢 **NVG** shader per visione notturna
- 🔴 **FLIR** shader termico
- 📺 **Scanline CRT** perché no

### Tempo

- 📅 **Viaggio nel tempo storico** — scegli una data e il globo si ripopola con
  terremoti, incendi ed eventi di quel giorno. Le immagini passano al livello
  MODIS/VIIRS corrispondente.
- 🎥 **Registrazione sessione** — premi REC, ferma, ottieni un replay JSON di
  tutto quello che è successo.

### Export

Screenshot PNG, GeoJSON, KML (con cartelle per livello) e JSON di sessione.

---

## Avvio rapido

Servono due terminali: un backend Fastify che aggrega i feed e un frontend Vite
che renderizza il globo.

```bash
git clone <your-fork-url> GlobeView
cd GlobeView

npm install
cd server && npm install && cd ..

cp .env.example .env
# Apri .env e inserisci le tre API key gratuite qui sotto.
```

**API key gratuite obbligatorie** (registrazione immediata, nessuna carta di credito):

| Chiave | Dove | A cosa serve |
|---|---|---|
| `VITE_MAPTILER_API_KEY` | https://cloud.maptiler.com/account/keys/ | Elevazione del terreno |
| `FIRMS_MAP_KEY` | https://firms.modaps.eosdis.nasa.gov/api/area/ | Incendi |
| `AISSTREAM_API_KEY` | https://aisstream.io | AIS marittimo |

**Chiavi opzionali** (l'app funziona anche senza; i livelli corrispondenti restano
vuoti):

| Chiave | Sblocca |
|---|---|
| `LLM_API_KEY` | Briefing AI + Chiedi al globo (gratis su https://console.groq.com) |
| `CDSE_CLIENT_ID` / `CDSE_CLIENT_SECRET` | Immagini Sentinel-1 / Sentinel-2 |
| `EOG_ACCESS_TOKEN` | VIIRS Boat Detection |

Poi avvia i due processi:

```bash
# Terminale 1 — backend su :3001
cd server && npm run dev

# Terminale 2 — frontend su :5173
npm run dev
```

Apri http://localhost:5173. Il globo dovrebbe avviarsi in pochi secondi; aerei e
terremoti compaiono per primi, i satelliti entro 30 secondi, AIS appena il
WebSocket si connette.

---

## Deploy Docker con un comando

```bash
cp .env.example .env
# inserisci le chiavi
docker compose up --build
# → http://localhost:5173
```

`docker-compose.yml` costruisce due immagini:

- `server` — backend Fastify (aggregazione feed + route AI)
- `web` — nginx che serve la SPA buildata e fa reverse proxy di `/api/` e `/sse/`

I flussi SSE restano attivi con `proxy_buffering off` e un timeout di lettura
lungo. I segreti restano in `.env` a runtime, mai dentro le immagini.

---

## Per approfondire

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — come funziona la pipeline dati,
  dall'API esterna al pixel del globo, e perché il renderer LOD scala a 10.000+
  entità live.
- [docs/LAYERS.md](docs/LAYERS.md) — ogni fonte dati, la sua licenza e cosa puoi
  fare con i dati.
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — Docker, reverse proxy, env e
  self-hosting su una macchina sempre accesa.

---

## Costruito con

CesiumJS · React 19 · TypeScript (strict) · Fastify · Zustand · satellite.js ·
H3 · Vite

Tutte le dipendenze hanno licenze permissive (MIT / Apache 2.0).

---

## Licenza

MIT — vedi [LICENSE](LICENSE).

Le attribuzioni delle fonti dati (NASA, USGS, ESA, FAA, Banca Mondiale, ecc.)
sono mostrate nell'app e elencate in [docs/LAYERS.md](docs/LAYERS.md).
