interface RawAircraft {
  hex: string;
  flight?: string;
  r?: string;
  t?: string;
  lat?: number;
  lon?: number;
  alt_baro?: number | "ground";
  alt_geom?: number;
  gs?: number;
  track?: number;
  baro_rate?: number;
  geom_rate?: number;
  nic?: number;
  nac_p?: number;
}

export interface NormalizedAircraft {
  id: string;
  lat: number;
  lon: number;
  alt: number;
  heading?: number;
  speed?: number;
  verticalRate?: number;
  label?: string;
  registration?: string;
  aircraftType?: string;
  nic?: number;
  nacP?: number;
}

/** Convert ADSB.lol raw aircraft to normalized format. Filters out entries without position. */
export function normalizeAircraft(raw: RawAircraft[]): NormalizedAircraft[] {
  const result: NormalizedAircraft[] = [];
  for (const ac of raw) {
    if (ac.lat == null || ac.lon == null) continue;

    const altFeet =
      typeof ac.alt_geom === "number"
        ? ac.alt_geom
        : typeof ac.alt_baro === "number"
          ? ac.alt_baro
          : 0;

    result.push({
      id: ac.hex,
      lat: ac.lat,
      lon: ac.lon,
      alt: altFeet * 0.3048, // feet → meters
      heading: ac.track,
      speed: ac.gs != null ? ac.gs * 0.514444 : undefined, // knots → m/s
      verticalRate:
        ac.geom_rate != null
          ? ac.geom_rate * 0.00508 // ft/min → m/s
          : ac.baro_rate != null
            ? ac.baro_rate * 0.00508
            : undefined,
      label: ac.flight?.trim(),
      registration: ac.r,
      aircraftType: ac.t,
      nic: ac.nic,
      nacP: ac.nac_p,
    });
  }
  return result;
}
