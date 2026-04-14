import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteStaticCopy } from "vite-plugin-static-copy";

const cesiumSource = "node_modules/cesium/Build/Cesium";

export default defineConfig({
  plugins: [
    react(),
    viteStaticCopy({
      targets: [
        { src: `${cesiumSource}/Workers/**/*`, dest: "cesium/Workers" },
        {
          src: `${cesiumSource}/ThirdParty/**/*`,
          dest: "cesium/ThirdParty",
        },
        { src: `${cesiumSource}/Assets/**/*`, dest: "cesium/Assets" },
        { src: `${cesiumSource}/Widgets/**/*`, dest: "cesium/Widgets" },
      ],
    }),
  ],
  define: {
    CESIUM_BASE_URL: JSON.stringify("/cesium"),
  },
  server: {
    proxy: {
      "/sse": "http://localhost:3001",
      "/api": "http://localhost:3001",
    },
  },
});
