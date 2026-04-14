import type { LayerId } from "./entities";

export interface LayerConfig {
  id: LayerId;
  label: string;
  enabled: boolean;
  attribution: string;
}

export const DEFAULT_LAYERS: Record<LayerId, LayerConfig> = {
  aircraft: {
    id: "aircraft",
    label: "Aircraft (ADSB.lol)",
    enabled: true,
    attribution: "ADSB.lol",
  },
  satellites: {
    id: "satellites",
    label: "Satellites (CelesTrak)",
    enabled: true,
    attribution: "CelesTrak",
  },
  nightlights: {
    id: "nightlights",
    label: "VIIRS Night Lights",
    enabled: false,
    attribution: "NASA GIBS / VIIRS Day Night Band",
  },
  earthquakes: {
    id: "earthquakes",
    label: "Earthquakes (USGS)",
    enabled: false,
    attribution: "USGS Earthquake Hazards Program",
  },
  fires: {
    id: "fires",
    label: "Fires (NASA FIRMS)",
    enabled: false,
    attribution: "NASA FIRMS",
  },
  maritime: {
    id: "maritime",
    label: "Maritime (AIS)",
    enabled: false,
    attribution: "aisstream.io",
  },
  events: {
    id: "events",
    label: "Events (EONET)",
    enabled: false,
    attribution: "NASA EONET",
  },
  jamming: {
    id: "jamming",
    label: "GPS Jamming",
    enabled: false,
    attribution: "Derived from ADSB.lol NIC/NACp",
  },
  outages: {
    id: "outages",
    label: "Internet Outages (IODA)",
    enabled: true,
    attribution: "IODA / Georgia Tech",
  },
  airspace: {
    id: "airspace",
    label: "Airspace TFRs (FAA)",
    enabled: true,
    attribution: "FAA TFR / ArcGIS",
  },
  financial: {
    id: "financial",
    label: "GDP per Capita (World Bank)",
    enabled: false,
    attribution: "World Bank Open Data",
  },
  vbd: {
    id: "vbd",
    label: "VIIRS Boat Detection",
    enabled: true,
    attribution: "NOAA/EOG VIIRS Boat Detection",
  },
};
