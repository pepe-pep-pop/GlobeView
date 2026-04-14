const attributions = [
  "Imagery: NASA GIBS (EOSDIS)",
  "© OpenStreetMap contributors",
  "Terrain: MapTiler",
  "Aircraft: ADSB.lol (ODbL)",
  "Satellites: CelesTrak",
  "Earthquakes: USGS",
  "Fires: NASA FIRMS",
  "Maritime: aisstream.io",
  "Events: GDELT Project",
];

export default function Attribution() {
  return (
    <div
      style={{
        position: "fixed",
        bottom: 0,
        left: 0,
        right: 0,
        background: "rgba(0, 0, 0, 0.6)",
        color: "#ccc",
        fontSize: "11px",
        padding: "3px 8px",
        zIndex: 1000,
        pointerEvents: "none",
      }}
    >
      {attributions.join(" | ")}
    </div>
  );
}
