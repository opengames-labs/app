import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const srcDir = resolve(fileURLToPath(new URL("./src", import.meta.url)));

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    // TanStack Router plugin must be registered before the React plugin.
    tanstackRouter({
      target: "react",
      autoCodeSplitting: true,
    }),
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      "@": srcDir,
    },
  },
  server: {
    proxy: {
      "/api": "http://127.0.0.1:8080",
      "/healthz": "http://127.0.0.1:8080",
      "/readyz": "http://127.0.0.1:8080",
      "/socket.io": {
        target: "http://127.0.0.1:8080",
        ws: true,
      },
      "/ws": {
        target: "http://127.0.0.1:8080",
        ws: true,
      },
    },
  },
});
