/** Raw aircraft object from ADSB.lol /v2 API response. */
export interface AdsbAircraft {
  hex: string;
  flight?: string;
  r?: string; // registration
  t?: string; // aircraft type
  category?: string;
  lat?: number;
  lon?: number;
  alt_baro?: number | "ground";
  alt_geom?: number;
  gs?: number; // ground speed (knots)
  track?: number; // heading (degrees)
  baro_rate?: number; // ft/min
  geom_rate?: number; // ft/min
  squawk?: string;
  emergency?: string;
  nic?: number;
  nac_p?: number;
  seen_pos?: number;
  seen?: number;
}

/** ADSB.lol /v2 endpoint response shape. */
export interface AdsbResponse {
  ac: AdsbAircraft[];
  msg: string;
  now: number;
  total: number;
  ctime: number;
  ptime: number;
}
