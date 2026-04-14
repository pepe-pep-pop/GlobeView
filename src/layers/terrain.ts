import { CesiumTerrainProvider } from "cesium";

export function createMapTilerTerrainProvider(): Promise<CesiumTerrainProvider> {
  const apiKey = import.meta.env.VITE_MAPTILER_API_KEY;
  if (!apiKey) {
    console.warn(
      "VITE_MAPTILER_API_KEY not set — terrain will be flat. See .env.example"
    );
  }
  return CesiumTerrainProvider.fromUrl(
    `https://api.maptiler.com/tiles/terrain-quantized-mesh-v2/?key=${apiKey ?? ""}`,
    { requestVertexNormals: true }
  );
}
