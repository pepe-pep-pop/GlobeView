# Data layers

Every live layer in GlobeView, with its source, license, and attribution
requirements. All are free to use for non-commercial and most commercial
purposes; check each source for specifics.

## Entity layers

| Layer | Source | API | License / Terms |
|---|---|---|---|
| Military aircraft | [ADSB.lol](https://adsb.lol) | `/v2/mil` | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) — attribution required |
| Satellites | [CelesTrak](https://celestrak.org) | OMM/JSON feed | Public data; attribution appreciated |
| Earthquakes (M 2.5+) | [USGS](https://earthquake.usgs.gov) | GeoJSON feed | [Public domain](https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits) |
| Wildfire hotspots | [NASA FIRMS](https://firms.modaps.eosdis.nasa.gov) | Area CSV | Free; requires API key, attribution required |
| Maritime AIS | [aisstream.io](https://aisstream.io) | WebSocket | Free tier; requires API key |
| Natural events | [NASA EONET](https://eonet.gsfc.nasa.gov) | REST | Free, attribution required |
| GPS jamming zones | Derived from ADS-B NIC/NACp | (computed client-side on server) | Same as ADSB.lol (ODbL) |
| Internet outages | [IODA](https://ioda.inetintel.cc.gatech.edu) (Georgia Tech) | REST | Free; attribution required |
| Airspace TFRs | [FAA / ArcGIS](https://tfr.faa.gov) | ArcGIS REST | Public data, US only |
| GDP per capita | [World Bank](https://data.worldbank.org) | Indicators API | [CC BY 4.0](https://datacatalog.worldbank.org/public-licenses) |
| VIIRS Boat Detection | [NOAA/EOG](https://eogdata.mines.edu) | Nightly CSV | Free with registration; attribution required |

## Imagery layers

| Layer | Source | Endpoint | License / Terms |
|---|---|---|---|
| Blue Marble (base) | [NASA GIBS](https://nasa-gibs.github.io) | WMTS (EPSG:3857) | Free, attribution required |
| VIIRS Night Lights | NASA GIBS | WMTS (EPSG:3857) | Free, attribution required |
| Sentinel-1 / Sentinel-2 (optional) | [Copernicus CDSE](https://dataspace.copernicus.eu) | OAuth2 + WMS | Free, requires registration |
| Terrain | [MapTiler](https://www.maptiler.com) | Quantized mesh | Free tier with API key; attribution required |

## LLM provider (optional)

The AI briefing and Q&A engines talk to any OpenAI-compatible endpoint.
Defaults to Groq's free tier (`llama-3.3-70b-versatile`) with automatic
fallback to `llama-3.1-8b-instant` on rate limit.

Configure via `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL_ID`,
`LLM_MODEL_FALLBACK`. Any OpenAI-compatible provider works: Groq, Mistral,
OpenRouter, Gemini (via OpenAI compat layer), self-hosted, etc.

## Attribution in-app

GlobeView displays attribution in the footer and linkable from the top-right
panel. If you fork or embed, **keep the attribution visible** — several of
the data sources require it contractually, and all of them appreciate it.
